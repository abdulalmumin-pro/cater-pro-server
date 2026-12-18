import { Router, type Request, type Response } from 'express';
import { requireRole, verifyJWT } from '../middlewares/auth';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Server is healthy',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

// TODO(remove): temporary test route.
router.get('/auth-test', verifyJWT, (req: Request, res: Response) => {
  res.status(200).json({ success: true, data: req.user });
});

// TODO(remove): temporary test route.
router.get(
  '/admin-test',
  verifyJWT,
  requireRole('admin'),
  (req: Request, res: Response) => {
    res.status(200).json({ success: true, data: req.user });
  },
);

export default router;
