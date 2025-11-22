// bitgetClient.js - Korrigierte Version mit richtiger Bitget API Granularity
const axios = require('axios');

// KORRIGIERTE Granularity Map für Bitget API
// Bitget erwartet: 1min, 5min, 15min, 30min, 1H, 4H, 12H, 1D, 1W, 1M
const GRANULARITY_MAP = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min', 
  '30m': '30min',
  '1H': '1H',
  '4H': '4H',
  '6H': '6H',
  '12H': '12H',
  '1D': '1D',
  '3D': '3D',
  '1W': '1W',
  '1M': '1M',
  // Abwärtskompatibilität
  '1min': '1min',
  '5min': '5min',
  '15min': '15min', // WICHTIG: Bitget erwartet '15min' nicht '15m'
  '30min': '30min',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
  '1w': '1W',
  '1mon': '1M'
};

async function getSpotPrice(symbol) {
  try {
    const res = await axios.get('https://api.bitget.com/api/v2/spot/market/tickers', {
      params: { symbol },
      timeout: 10000
    });
    
    if (res.data.code === '00000' && res.data.data?.[0]?.lastPr) {
      const price = parseFloat(res.data.data[0].lastPr);
      console.log(`✅ Bitget Price: ${symbol} = $${price}`);
      return price;
    }
    console.warn('❌ Bitget: Keine Preisdaten erhalten');
    return null;
  } catch (error) {
    console.error('❌ Bitget Price Error:', error.message);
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

    console.log(`🔍 Bitget Candles Request: symbol=${symbol}, granularity=${granularity}, limit=${limit}`);

    const res = await axios.get('https://api.bitget.com/api/v2/spot/market/candles', {
      params: { 
        symbol, 
        granularity, 
        limit: Math.min(limit, 1000) 
      },
      timeout: 15000
    });

    console.log(`📊 Bitget Response Code: ${res.data.code}`);
    
    if (res.data.code !== '00000') {
      console.error('❌ Bitget API Error:', res.data.msg || 'Unknown error');
      return [];
    }

    if (!Array.isArray(res.data.data)) {
      console.warn('❌ Bitget: Keine Candledaten im Response');
      return [];
    }

    const candles = res.data.data.map(candle => ({
      timestamp: parseInt(candle[0]),
      open: parseFloat(candle[1]),
      high: parseFloat(candle[2]),
      low: parseFloat(candle[3]),
      close: parseFloat(candle[4]),
      volume: parseFloat(candle[5])
    })).reverse();

    console.log(`✅ Bitget Candles: ${symbol} (${granularity}) - ${candles.length} candles`);
    
    if (candles.length > 0) {
      console.log(`📈 Letzte Candle: $${candles[candles.length-1].close}`);
    }
    
    return candles;
      
  } catch (error) {
    console.error(`❌ Bitget Candles Error für ${symbol}:`, error.message);
    if (error.response) {
      console.error('📋 Response Data:', error.response.data);
      console.error('🔢 Response Status:', error.response.status);
      console.error('🔤 Response Headers:', error.response.headers);
    }
    return [];
  }
}

async function getMarketStatus() {
  try {
    const res = await axios.get('https://api.bitget.com/api/v2/spot/market/tickers', {
      params: { symbol: 'BTCUSDT' },
      timeout: 10000
    });
    return res.data.code === '00000';
  } catch (error) {
    console.error('❌ Bitget Market Status Error:', error.message);
    return false;
  }
}

// KORREKTER EXPORT - benannte Exporte
module.exports = {
  getSpotPrice,
  getCandles,
  getMarketStatus
};