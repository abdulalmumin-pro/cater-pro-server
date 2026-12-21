import { Router } from 'express';
import { verifyJWT } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { getProfile, updateProfile } from './profile.controller';
import { updateProfileSchema } from './profile.schema';

const router = Router();

router.use(verifyJWT);

router.get('/', getProfile);
router.patch('/', validate(updateProfileSchema), updateProfile);

export default router;
