import { NextResponse } from 'next/server';

export async function GET() {
  // Demo mode - works without MongoDB for UI testing
  return NextResponse.json({
    status: 'demo',
    mode: 'demo',
    message: 'Running in demo mode. Configure MongoDB Atlas IP whitelist to enable storage.',
    mongoHint: 'Add IP 18.206.13.208 to MongoDB Atlas Network Access',
    serverIp: '18.206.13.208',
    // Demo data
    sources: ['ecocomfort.co', 'demo-source'],
    stats: [
      { _id: 'ecocomfort.co', count: 15 },
      { _id: 'demo-source', count: 5 }
    ],
    totalDocuments: 20,
    embeddingModel: 'minimax-embetext-01'
  });
}
