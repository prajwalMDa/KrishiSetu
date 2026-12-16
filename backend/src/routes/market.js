import express from 'express';
import {
  generateHistoricalCandles,
  getMandiSummaries,
  KARNATAKA_REGIONS,
  resolveMandiRegion
} from '../services/mandiEngine.js';

const router = express.Router();

router.get('/benchmarks', (req, res) => {
  const selectedRegion = resolveMandiRegion(req.query.region ? String(req.query.region) : undefined);
  const summaries = getMandiSummaries(selectedRegion);

  res.json({
    regions: KARNATAKA_REGIONS,
    selectedRegion,
    summaries
  });
});

router.get('/candles', (req, res) => {
  const crop = String(req.query.crop || 'Tomato');
  const timeframe = String(req.query.timeframe || '1m');
  const region = resolveMandiRegion(req.query.region ? String(req.query.region) : undefined);

  const candles = generateHistoricalCandles(crop, timeframe, region);
  res.json({ crop, timeframe, region, candles });
});

export default router;
