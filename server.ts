import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // API route for parsing voice dictation into structured expense/income items
  app.post('/api/parse-voice', async (req, res) => {
    try {
      const { transcript, defaultDate } = req.body;
      if (!transcript || typeof transcript !== 'string') {
        return res.status(400).json({ error: 'Transcript is required' });
      }

      const todayStr = defaultDate || new Date().toISOString().split('T')[0];

      const prompt = `Analyze this voice dictation transcript from a personal finance tracker for year 2027: "${transcript}".
Extract all expense and income items mentioned.
For each item, determine:
1. type: "Expense" or "Income"
2. item: Description of what was bought or earned (string)
3. location: Where it happened or vendor name (string, or "General" if not specified)
4. category: One of ["Food", "Transport", "Shopping", "Bills", "Entertainment", "Health", "Salary/Income", "Other"]
5. amount: Numeric value (number)
6. worthIt: "Yes", "No", or "Neutral" (auto-inferred from tone, expressions like "totally worth it", "waste of money", etc.)
7. notes: Brief summary or context (string)
8. date: YYYY-MM-DD format (use ${todayStr} unless a specific date/day is mentioned)

Return a JSON array of objects matching this structure.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: ['Expense', 'Income'] },
                item: { type: 'string' },
                location: { type: 'string' },
                category: {
                  type: 'string',
                  enum: ['Food', 'Transport', 'Shopping', 'Bills', 'Entertainment', 'Health', 'Salary/Income', 'Other']
                },
                amount: { type: 'number' },
                worthIt: { type: 'string', enum: ['Yes', 'No', 'Neutral'] },
                notes: { type: 'string' },
                date: { type: 'string' }
              },
              required: ['type', 'item', 'location', 'category', 'amount', 'worthIt', 'notes', 'date']
            }
          }
        }
      });

      const jsonText = interaction.output_text?.trim() || '[]';
      const parsedItems = JSON.parse(jsonText);
      return res.json({ success: true, items: parsedItems });
    } catch (error: any) {
      console.error('Error parsing voice dictation:', error);
      return res.status(500).json({ error: error.message || 'Failed to parse voice transcript' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VoiceSpend 2027 server running on http://localhost:${port}`);
  });
}

startServer();
