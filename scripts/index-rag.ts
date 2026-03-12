import { MongoClient } from 'mongodb';
import { OpenAIEmbeddings } from '@langchain/openai';
import { MongoDBAtlasVectorSearch } from '@langchain/mongodb';

const MONGODB_URI = 'mongodb+srv://openclaw:4GPgSOhqNkKMRmfB@cluster0.ma3ickz.mongodb.net/?appName=Cluster0';
const DB_NAME = 'openclaw_rag';
const COLLECTION_NAME = 'knowledge';

const ecocomfortContent = `
# EcoComfort - Organic Bedding Canada

## Company Overview
EcoComfort is a Canadian company selling organic, chemical-free bedding products. They specialize in natural materials like kapok, bamboo, and Australian wool.

## Products
1. **Kamboo Pillow** - Wild-harvested rainforest kapok, bamboo viscose - $94.00
2. **Bamboo Duvet** - Moso bamboo from mountain forests - $206.00
3. **Australian Wool Duvet** - Pasture-raised Australian sheep wool - $206.00
4. **Bamboo Mattress Protector** - Natural bamboo waterproof protection - $75.00

## Key Selling Points
- 100% Natural Materials
- Zero Chemicals
- OEKO-TEX certified chemical-free
- 100-Days Money-Back Guarantee
- Hypoallergenic by nature
- Temperature Regulating
- Biodegradable
- Safe for babies

##Certifications
- OEKO-TEX Standard 100 - tested for over 1,000 harmful chemicals

## Company Stats
- 10K+ Happy Customers
- 4.87 ★ Reviews
- 24/7 Support Available

## Care Instructions
- Organic cotton: Machine wash warm, tumble dry low
- Kapok pillows: Spot clean the cover, air fluff, don't machine wash
- Wool duvets: Dry clean or wash by hand with care, lay flat to air dry

## Trial & Returns
100-night natural trial - your body needs over 30 days to adapt to natural materials. Full refund, no questions asked.

## FAQ
- Products are REALLY chemical-free (OEKO-TEX certified)
- Natural materials better than synthetic (breathable, temperature regulating)
- Safe for kids and babies
- Natural materials outlast synthetics, get softer with washing
`;

async function indexContent() {
  const client = new MongoClient(MONGODB_URI);
  
  try {
    await client.connect();
    console.log('Connected to MongoDB');
    
    const db = client.db(DB_NAME);
    const collection = db.collection(COLLECTION_NAME);
    
    // Check if already indexed
    const existing = await collection.countDocuments({ source: 'ecocomfort.co' });
    if (existing > 0) {
      console.log('EcoComfort content already indexed');
      return;
    }
    
    // Create embeddings
    const embeddings = new OpenAIEmbeddings({
      model: 'text-embedding-3-small',
      openAIApiKey: process.env.OPENAI_API_KEY
    });
    
    // Split into chunks (simple split for now)
    const chunks = ecocomfortContent.split('\n## ').map((chunk, i) => ({
      content: i === 0 ? chunk : '## ' + chunk,
      source: 'ecocomfort.co',
      chunkIndex: i
    }));
    
    console.log(`Indexing ${chunks.length} chunks...`);
    
    // Generate embeddings and store
    for (const chunk of chunks) {
      const embedding = await embeddings.embedQuery(chunk.content);
      
      await collection.insertOne({
        ...chunk,
        embedding,
        createdAt: new Date()
      });
    }
    
    console.log('EcoComfort indexed successfully!');
    
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await client.close();
  }
}

indexContent();
