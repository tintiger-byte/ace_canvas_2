import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import multer from 'multer';
import sharp from 'sharp';
import fs from 'fs';
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from 'dotenv';

dotenv.config();

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  const upload = multer({ dest: 'uploads/' });

  // --- API Routes ---

  // Image Optimization with Sharp
  app.post('/api/upload', upload.single('image'), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
      
      const outputPath = `uploads/opt-${req.file.filename}.webp`;
      await sharp(req.file.path)
        .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(outputPath);

      const base64 = fs.readFileSync(outputPath, { encoding: 'base64' });
      
      // Cleanup
      fs.unlinkSync(req.file.path);
      fs.unlinkSync(outputPath);

      res.json({ url: `data:image/webp;base64,${base64}` });
    } catch (error) {
      console.error('Upload error:', error);
      res.status(500).json({ error: 'Failed to process image' });
    }
  });

  // Gemini Feedback
  app.post('/api/ai/feedback', async (req, res) => {
    const { description, artworkContext } = req.body;
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `You are an art education assistant. A student described an artwork as: "${description}". The artwork context: ${artworkContext}. Provide a short, encouraging feedback (max 2 sentences) in Korean that helps the student observe more deeply and describe more accurately.`,
      });
      res.json({ feedback: response.text });
    } catch (error) {
      console.error('AI Feedback error:', error);
      res.status(500).json({ error: 'AI failed' });
    }
  });

  // Imagen Image Generation
  app.post('/api/ai/generate', async (req, res) => {
    const { description } = req.body;
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [{ text: `A high-quality artistic painting based on this description: ${description}. Fine art style.` }],
        },
        config: { imageConfig: { aspectRatio: "1:1" } },
      });

      let imageUrl = null;
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          imageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }
      res.json({ imageUrl });
    } catch (error) {
      console.error('AI Generate error:', error);
      res.status(500).json({ error: 'AI failed' });
    }
  });

  // OCR via Gemini
  app.post('/api/ai/ocr', async (req, res) => {
    const { imageBase64 } = req.body;
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          { text: "Extract the handwritten text from this image and return it as a string. If no text is found, return empty string." },
          { inlineData: { data: imageBase64.split(',')[1], mimeType: "image/png" } }
        ],
      });
      res.json({ text: response.text });
    } catch (error) {
      console.error('OCR error:', error);
      res.status(500).json({ error: 'OCR failed' });
    }
  });

  // --- Vite Middleware ---
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
