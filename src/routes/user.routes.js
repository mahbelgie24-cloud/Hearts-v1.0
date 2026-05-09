import express from 'express';
import UserService from '../services/user.service.js';

const router = express.Router();

// GET /api/users/:username/stats
// Public endpoint — no auth required
router.get('/:username/stats', async (req, res) => {
  try {
    const user = await UserService.findByUsername(req.params.username);
    if (!user) {
      return res.status(404).json({ error: 'USER_NOT_FOUND' });
    }
    const stats = await UserService.getStats(user.id);
    res.json({ username: user.username, displayName: user.display_name, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/users/:username/history
// Public endpoint — no auth required
router.get('/:username/history', async (req, res) => {
  try {
    const user = await UserService.findByUsername(req.params.username);
    if (!user) {
      return res.status(404).json({ error: 'USER_NOT_FOUND' });
    }
    const history = await UserService.getGameHistory(user.id, {
      page: req.query.page,
      limit: req.query.limit
    });
    res.json({ username: user.username, history: history.records, pagination: { page: history.page, limit: history.limit } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
