import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { insertSourcemap } from '../services/storage';

export const sourcemapRouter = Router();

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const appId = req.body.appId || 'unknown';
      const release = req.body.release || 'unknown';
      const dir = path.join(UPLOAD_DIR, appId, release);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      cb(null, file.originalname);
    },
  }),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max
  },
  fileFilter: (_req, file, cb) => {
    if (file.originalname.endsWith('.map') || file.originalname.endsWith('.js.map')) {
      cb(null, true);
    } else {
      cb(new Error('Only .map files are allowed'));
    }
  },
});

sourcemapRouter.post('/', upload.single('file'), (req: Request, res: Response): void => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }

  const { appId, release } = req.body;

  if (!appId || !release) {
    res.status(400).json({ error: 'appId and release are required' });
    return;
  }

  try {
    insertSourcemap({
      appId,
      release,
      filename: req.file.originalname,
      filepath: req.file.path,
    });

    res.status(201).json({
      message: 'SourceMap uploaded successfully',
      filename: req.file.originalname,
      appId,
      release,
    });
  } catch (err) {
    console.error('[Monitor Server] Error saving sourcemap:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
