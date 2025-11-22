// bitgetClient.js - Korrigierte Version mit benannten Exporten
const axios = require('axios');

const GRANULARITY_MAP = {
  '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m',
  '1H': '1H', '4H': '4H', '6H': '6H', '12H': '12H',
  '1D': '1D', '3D': '3D', '1W': '1W', '1M': '1M',
  '1min': '1m', '5min': '5m', '15min': '15m', '30min': '30m',
  '1h': '1H', '4h': '4H', '1d': '1D', '1w': '1W', '1mon': '1M'
};

// Einfache Funktionen statt Klasse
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

    const res = await axios.get('https://api.bitget.com/api/v2/spot/market/candles', {
      params: { 
        symbol, 
        granularity, 
        limit: Math.min(limit, 1000) 
      },
      timeout: 15000
    });

    if (res.data.code !== '00000' || !Array.isArray(res.data.data)) {
      console.warn('❌ Bitget: Keine Candledaten erhalten');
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

    console.log(`✅ Bitget Candles: ${symbol} (${interval}) - ${candles.length} candles`);
    return candles;
      
  } catch (error) {
    console.error(`❌ Bitget Candles Error für ${symbol}:`, error.message);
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