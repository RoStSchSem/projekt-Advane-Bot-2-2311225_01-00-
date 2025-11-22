// bitgetClient.js – Qwenny – Korrigierte Bitget API-Anbindung mit korrekten Granularitäten
const axios = require('axios');

// ✅ Mapping von interner Granularität zu Bitget
const GRANULARITY_MAP = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1H': '1H',
  '4H': '4H',
  '6H': '6H',
  '12H': '12H',
  '1D': '1D',
  '3D': '3D',
  '1W': '1W',
  '1M': '1M',
  // Abwärtskompatibilität
  '1min': '1m',
  '5min': '5m',
  '15min': '15m',
  '30min': '30m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
  '1w': '1W'
};

async function getSpotPrice(symbol) {
  try {
    const response = await axios.get('https://api.bitget.com/api/v2/spot/market/tickers', {
      params: { symbol },
      timeout: 5000
    });

    if (response.data.code === '00000' && response.data.data?.[0]?.lastPr) {
      return parseFloat(response.data.data[0].lastPr);
    }
    return null;
  } catch (error) {
    return null;
  }
}

async function getCandles(symbol, interval, limit = 100) {
  try {
    const granularity = GRANULARITY_MAP[interval] || interval;
    if (!granularity) {
      console.error(`❌ Unbekannte Granularität: ${interval}`);
      return [];
    }

    const response = await axios.get('https://api.bitget.com/api/v2/spot/market/candles', {
      params: {
        symbol: symbol,
        granularity: granularity,
        limit: Math.min(limit, 1000) // Max 1000 bei Bitget
      },
      timeout: 10000
    });

    if (response.data.code !== '00000') {
      throw new Error(`Bitget API Error: ${response.data.msg}`);
    }

    // Bitget gibt Candles im Format [ts, open, high, low, close, volume] zurück
    return response.data.data.map(candle => ({
      timestamp: parseInt(candle[0]),
      open: parseFloat(candle[1]),
      high: parseFloat(candle[2]),
      low: parseFloat(candle[3]),
      close: parseFloat(candle[4]),
      volume: parseFloat(candle[5])
    })).reverse(); // Älteste zuerst für technische Indikatoren
  } catch (error) {
    console.error(` candle-Fehler für ${symbol} (${interval}):`, error.message);
    return [];
  }
}

module.exports = { getSpotPrice, getCandles };