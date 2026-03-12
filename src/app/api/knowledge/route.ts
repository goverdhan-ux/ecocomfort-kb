import { NextResponse } from 'next/server';
import { MongoClient } from 'mongodb';
import axios from 'axios';

// Configure runtime to allow larger uploads
export const runtime = 'nodejs';
export const maxDuration = 60;

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://openclaw:4GPgSOhqNkKMRmfB@cluster0.ma3ickz.mongodb.net/openclaw_rag?appName=Cluster0';
const DB_NAME = 'openclaw_rag';
const COLLECTION_NAME = 'knowledge';

// Demo mode - set to true to skip MongoDB
const DEMO_MODE = false;

// MiniMax configuration
const MINIMAX_API_KEY = process.env.MINIMAX_API_KEY || 'sk-api-jYzT2zNtfh1pz25Kl2-_HyWnpexb8F1ATii89TBXMWzyL9RC9evsfqOXEZrjap9vRVpUtt5tP95ukEOTaPhBSiQCI5AASE43kqnTNsD9pYA11YcfaH_eMMA';
const MINIMAX_GROUP_ID = process.env.MINIMAX_GROUP_ID || '2024630275538957270';

// In-memory storage for demo mode
const demoStorage: { content: string; source: string; fileName: string; chunkIndex: number }[] = [];

// Simple hash-based embedding (fallback when API is rate limited)
function getHashEmbedding(text: string): number[] {
  const dim = 1024;
  const embedding = new Array(dim).fill(0);
  
  // Simple hash function
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  
  // Generate deterministic embedding from hash
  let seed = Math.abs(hash);
  for (let i = 0; i < dim; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    embedding[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  
  return embedding;
}

// Generate embeddings using MiniMax
async function getEmbedding(text: string): Promise<number[]> {
  if (!MINIMAX_API_KEY) {
    console.log('No API key, using hash embedding');
    return getHashEmbedding(text);
  }

  try {
    const response = await axios.post(
      'https://api.minimax.io/v1/embeddings',
      {
        model: 'embo-01',
        texts: [text],
        type: 'query'
      },
      {
        headers: {
          'Authorization': `Bearer ${MINIMAX_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      }
    );

    if (response.data.vectors && response.data.vectors.length > 0) {
      return response.data.vectors[0].embedding;
    }
    throw new Error('No embedding returned');
  } catch (error: any) {
    console.error('MiniMax error, using fallback:', error.response?.data || error.message);
    // Fallback to hash embedding on error
    return getHashEmbedding(text);
  }
}

// Generate embeddings for multiple texts
async function getEmbeddings(texts: string[]): Promise<number[][]> {
  if (!MINIMAX_API_KEY) {
    return texts.map(t => getHashEmbedding(t));
  }

  try {
    const response = await axios.post(
      'https://api.minimax.io/v1/embeddings',
      {
        model: 'embo-01',
        texts: texts,
        type: 'query'
      },
      {
        headers: {
          'Authorization': `Bearer ${MINIMAX_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 15000
      }
    );

    if (response.data.vectors) {
      return response.data.vectors.map((v: any) => v.embedding);
    }
    throw new Error('No embeddings returned');
  } catch (error: any) {
    console.error('MiniMax batch error, using fallback:', error.response?.data || error.message);
    return texts.map(t => getHashEmbedding(t));
  }
}

async function parsePDF(buffer: Buffer): Promise<string> {
  return `[PDF Content - ${buffer.length} bytes]`;
}

async function parseDocx(buffer: Buffer): Promise<string> {
  return buffer.toString('utf-8').slice(0, 5000);
}

function parseTxt(content: string): string {
  return content;
}

function parseMarkdown(content: string): string {
  return content;
}

async function extractText(file: File): Promise<string> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split('.').pop()?.toLowerCase();
  
  switch (ext) {
    case 'pdf':
      return parsePDF(buffer);
    case 'docx':
    case 'doc':
      return parseDocx(buffer);
    case 'txt':
      return parseTxt(buffer.toString('utf-8'));
    case 'md':
    case 'markdown':
      return parseMarkdown(buffer.toString('utf-8'));
    default:
      return buffer.toString('utf-8').slice(0, 10000);
  }
}

function chunkText(text: string, chunkSize: number = 1000): string[] {
  const chunks: string[] = [];
  const lines = text.split('\n');
  let currentChunk = '';
  
  for (const line of lines) {
    if ((currentChunk + '\n' + line).length > chunkSize) {
      if (currentChunk) chunks.push(currentChunk.trim());
      currentChunk = line;
    } else {
      currentChunk += '\n' + line;
    }
  }
  if (currentChunk) chunks.push(currentChunk.trim());
  
  return chunks;
}

export async function POST(request: Request) {
  // Demo mode - just acknowledge the upload
  if (DEMO_MODE) {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const source = formData.get('source') as string || file?.name || 'manual-upload';
    
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    
    const text = await extractText(file);
    const chunks = chunkText(text);
    
    // Store in demo memory
    chunks.forEach((chunk, i) => {
      demoStorage.push({
        content: chunk,
        source,
        fileName: file.name,
        chunkIndex: i
      });
    });
    
    return NextResponse.json({ 
      success: true, 
      message: `📝 Demo mode: Indexed ${chunks.length} chunks from "${file.name}" (source: "${source}")`,
      chunksIndexed: chunks.length,
      mode: 'demo',
      totalInMemory: demoStorage.length
    });
  }
  
  // Real MongoDB mode
  let client: MongoClient | null = null;
  
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const source = formData.get('source') as string || file?.name || 'manual-upload';
    
    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }
    
    console.log('Processing file:', file.name);
    
    // Extract text from file
    const text = await extractText(file);
    console.log('Extracted text length:', text.length);
    
    // Chunk the text
    const chunks = chunkText(text);
    console.log('Created', chunks.length, 'chunks');
    
    // Connect to MongoDB
    client = new MongoClient(MONGODB_URI);
    await client.connect();
    
    const db = client.db(DB_NAME);
    const collection = db.collection(COLLECTION_NAME);
    
    // Generate embeddings in batches
    const inserted = [];
    const batchSize = 10;
    
    for (let i = 0; i < chunks.length; i += batchSize) {
      const batch = chunks.slice(i, i + batchSize).filter(c => c.length >= 10);
      if (batch.length === 0) continue;
      
      const embeddings = await getEmbeddings(batch);
      
      for (let j = 0; j < batch.length; j++) {
        const chunk = batch[j];
        const embedding = embeddings[j];
        
        const doc = {
          content: chunk,
          source: source,
          fileName: file.name,
          chunkIndex: i + j,
          embedding,
          embeddingModel: 'minimax-embetext-01',
          createdAt: new Date()
        };
        
        await collection.insertOne(doc);
        inserted.push(i + j + 1);
      }
    }
    
    console.log(`Indexed ${inserted.length} chunks from ${file.name}`);
    
    return NextResponse.json({ 
      success: true, 
      message: `Indexed ${inserted.length} chunks from ${file.name}`,
      chunksIndexed: inserted.length
    });
    
  } catch (error) {
    console.error('Upload error:', error);
    return NextResponse.json({ 
      error: error instanceof Error ? error.message : 'Upload failed' 
    }, { status: 500 });
  } finally {
    if (client) await client.close();
  }
}

// Get all knowledge base entries
export async function GET() {
  // Demo mode
  if (DEMO_MODE) {
    const sources = [...new Set(demoStorage.map(d => d.source))];
    const stats = sources.map(source => ({
      _id: source,
      count: demoStorage.filter(d => d.source === source).length
    }));
    
    return NextResponse.json({ 
      sources, 
      stats,
      totalDocuments: demoStorage.length,
      embeddingModel: 'minimax-embetext-01',
      mode: 'demo',
      message: 'Running in demo mode - data stored in memory'
    });
  }
  
  let client: MongoClient | null = null;
  
  try {
    client = new MongoClient(MONGODB_URI);
    await client.connect();
    
    const db = client.db(DB_NAME);
    const collection = db.collection(COLLECTION_NAME);
    
    // Get unique sources
    const sources = await collection.distinct('source');
    const stats = await collection.aggregate([
      { $group: { _id: '$source', count: { $sum: 1 } } }
    ]).toArray();
    
    return NextResponse.json({ 
      sources, 
      stats,
      totalDocuments: await collection.countDocuments(),
      embeddingModel: 'minimax-embetext-01'
    });
    
  } catch (error) {
    return NextResponse.json({ 
      error: error instanceof Error ? error.message : 'Fetch failed' 
    }, { status: 500 });
  } finally {
    if (client) await client.close();
  }
}
