'use client';

import { useState, useEffect } from 'react';

interface KnowledgeStats {
  sources: string[];
  stats: { _id: string; count: number }[];
  totalDocuments: number;
}

export default function KnowledgeBase() {
  const [file, setFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [stats, setStats] = useState<KnowledgeStats | null>(null);
  const [source, setSource] = useState('');
  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      // First check basic status
      const statusRes = await fetch('/api/status');
      const statusData = await statusRes.json();
      
      // Then try to get stats from MongoDB
      const res = await fetch('/api/knowledge');
      const data = await res.json();
      
      if (data.sources) {
        setStats(data);
        setMessage('');
      } else {
        setMessage(`⚠️ Database not connected. ${statusData.mongoHint || 'Check MongoDB Atlas Network Access'}`);
      }
    } catch (err) {
      setMessage('⚠️ Could not connect to database - check MongoDB IP whitelist');
    }
  };

  const handleUpload = async () => {
    if (!file && !pastedText.trim()) return;
    
    setUploading(true);
    setMessage('');
    
    try {
      const formData = new FormData();
      
      if (inputMode === 'file' && file) {
        formData.append('file', file);
      } else if (inputMode === 'text' && pastedText.trim()) {
        // Create a virtual file from pasted text
        const blob = new Blob([pastedText], { type: 'text/plain' });
        const textFile = new File([blob], source || 'pasted-text.txt', { type: 'text/plain' });
        formData.append('file', textFile);
      }
      
      if (source) formData.append('source', source);
      
      const res = await fetch('/api/knowledge', {
        method: 'POST',
        body: formData
      });
      
      const data = await res.json();
      
      if (data.success) {
        setMessage(data.message);
        setFile(null);
        setPastedText('');
        setSource('');
        fetchStats();
      } else {
        setMessage(`Error: ${data.error}`);
      }
    } catch (err) {
      setMessage(`Error: ${err}`);
    } finally {
      setUploading(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-emerald-100 p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-emerald-800 mb-2">
            🌿 EcoComfort Knowledge Base
          </h1>
          <p className="text-emerald-600">Upload files or paste text to train your AI</p>
        </div>

        {/* Stats Cards */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
            <div className="bg-white rounded-xl shadow-md p-6 text-center">
              <div className="text-3xl font-bold text-emerald-600">{stats.totalDocuments}</div>
              <div className="text-gray-500">Total Chunks</div>
            </div>
            <div className="bg-white rounded-xl shadow-md p-6 text-center">
              <div className="text-3xl font-bold text-emerald-600">{stats.sources.length}</div>
              <div className="text-gray-500">Sources</div>
            </div>
            <div className="bg-white rounded-xl shadow-md p-6 text-center">
              <div className="text-3xl font-bold text-emerald-600">
                {stats.stats.reduce((acc, s) => acc + s.count, 0)}
              </div>
              <div className="text-gray-500">Indexed Docs</div>
            </div>
          </div>
        )}

        {/* Upload Section */}
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-8">
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">📤 Add Knowledge</h2>
          
          {/* Input Mode Toggle */}
          <div className="flex gap-4 mb-6">
            <button
              onClick={() => setInputMode('file')}
              className={`flex-1 py-3 px-6 rounded-xl font-medium transition-colors ${
                inputMode === 'file' 
                  ? 'bg-emerald-600 text-white' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              📄 Upload File
            </button>
            <button
              onClick={() => setInputMode('text')}
              className={`flex-1 py-3 px-6 rounded-xl font-medium transition-colors ${
                inputMode === 'text' 
                  ? 'bg-emerald-600 text-white' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              ✏️ Paste Text
            </button>
          </div>

          <div className="space-y-6">
            {/* Source Name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Source Name
              </label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g., company-handbook, product-info, ecocomfort"
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
            </div>

            {/* File Input */}
            {inputMode === 'file' && (
              <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-emerald-500 transition-colors">
                <input
                  type="file"
                  id="file-upload"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="hidden"
                  accept=".pdf,.docx,.doc,.txt,.md,.markdown"
                />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <div className="text-5xl mb-4">📄</div>
                  {file ? (
                    <div>
                      <p className="font-medium text-gray-800">{file.name}</p>
                      <p className="text-sm text-gray-500">{formatBytes(file.size)}</p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-gray-600">Click to upload or drag and drop</p>
                      <p className="text-sm text-gray-400 mt-1">PDF, DOCX, TXT, MD (max 10MB)</p>
                    </div>
                  )}
                </label>
              </div>
            )}

            {/* Text Input */}
            {inputMode === 'text' && (
              <div>
                <textarea
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste your text content here..."
                  rows={8}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-none"
                />
                <p className="text-sm text-gray-500 mt-2">
                  {pastedText.length} characters
                </p>
              </div>
            )}

            {/* Upload Button */}
            <button
              onClick={handleUpload}
              disabled={uploading || (!file && !pastedText.trim())}
              className="w-full py-4 bg-emerald-600 text-white font-semibold rounded-xl hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
            >
              {uploading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Processing...
                </span>
              ) : (
                '🚀 Upload & Index'
              )}
            </button>

            {/* Message */}
            {message && (
              <div className={`p-4 rounded-lg ${message.includes('Error') ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
                {message}
              </div>
            )}
          </div>
        </div>

        {/* Sources List */}
        {stats && stats.sources.length > 0 && (
          <div className="bg-white rounded-2xl shadow-xl p-8">
            <h2 className="text-2xl font-semibold text-gray-800 mb-6">📚 Indexed Sources</h2>
            <div className="space-y-3">
              {stats.stats.map((stat) => (
                <div key={stat._id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <span className="font-medium text-gray-700">{stat._id}</span>
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-700 rounded-full text-sm">
                    {stat.count} chunks
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="text-center mt-8 text-gray-500 text-sm">
          <p>Powered by OpenClaw RAG • MiniMax Embeddings</p>
        </div>
      </div>
    </div>
  );
}
