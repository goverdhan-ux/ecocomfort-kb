import { NextResponse } from 'next/server';
import { MongoClient } from 'mongodb';
import axios from 'axios';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://openclaw:4GPgSOhqNkKMRmfB@cluster0.ma3ickz.mongodb.net/openclaw_rag?appName=Cluster0';
const DB_NAME = 'openclaw_rag';
const COLLECTION_NAME = 'knowledge';

const MINIMAX_API_KEY = process.env.MINIMAX_API_KEY || 'sk-api-jYzT2zNtfh1pz25Kl2-_HyWnpexb8F1ATii89TBXMWzyL9RC9evsfqOXEZrjap9vRVpUtt5tP95ukEOTaPhBSiQCI5AASE43kqnTNsD9pYA11YcfaH_eMMA';
const MINIMAX_GROUP_ID = process.env.MINIMAX_GROUP_ID || '2024630275538957270';

// Simple hash-based embedding (fallback)
function getHashEmbedding(text: string): number[] {
  const dim = 1024;
  const embedding = new Array(dim).fill(0);
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  let seed = Math.abs(hash);
  for (let i = 0; i < dim; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    embedding[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return embedding;
}

// Generate embedding using MiniMax
async function getEmbedding(text: string): Promise<number[]> {
  if (!MINIMAX_API_KEY) {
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
    console.error('Embedding error, using fallback:', error.response?.data || error.message);
    return getHashEmbedding(text);
  }
}

export async function POST(request: Request) {
  let client: MongoClient | null = null;
  
  try {
    const { query } = await request.json();
    
    if (!query) {
      return NextResponse.json({ error: 'No query provided' }, { status: 400 });
    }
    
    client = new MongoClient(MONGODB_URI);
    await client.connect();
    
    const db = client.db(DB_NAME);
    const collection = db.collection(COLLECTION_NAME);
    
    // Generate embedding for query
    const queryEmbedding = await getEmbedding(query);
    
    // Find similar documents using cosine similarity
    const results = await collection.aggregate([
      {
        $addFields: {
          score: {
            $reduce: {
              input: { $range: [0, { $size: "$embedding" }] },
              initialValue: 0,
              in: {
                $add: [
                  "$$value",
                  { $multiply: [{ $arrayElemAt: ["$embedding", "$$this"] }, { $arrayElemAt: [queryEmbedding, "$$this"] }] }
                ]
              }
            }
          }
        }
      },
      { $sort: { score: -1 } },
      { $limit: 5 },
      {
        $project: {
          content: 1,
          source: 1,
          fileName: 1,
          score: 1
        }
      }
    ]).toArray();
    
    return NextResponse.json({ 
      query,
      results,
      embeddingModel: 'minimax-embetext-01'
    });
    
  } catch (error) {
    console.error('Query error:', error);
    return NextResponse.json({ 
      error: error instanceof Error ? error.message : 'Query failed' 
    }, { status: 500 });
  } finally {
    if (client) await client.close();
  }
}
