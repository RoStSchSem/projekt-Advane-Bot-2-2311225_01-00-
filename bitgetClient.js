// bitgetClient.js - Erweiterte Bitget API Client
const axios = require('axios');

const GRANULARITY_MAP = {
  '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m',
  '1H': '1H', '4H': '4H', '6H': '6H', '12H': '12H',
  '1D': '1D', '3D': '3D', '1W': '1W', '1M': '1M',
  '1min': '1m', '5min': '5m', '15min': '15m', '30min': '30m',
  '1h': '1H', '4h': '4H', '1d': '1D', '1w': '1W', '1mon': '1M'
};

class BitgetClient {
  constructor() {
    this.baseURL = 'https://api.bitget.com/api/v2/spot/market';
    this.timeout = 10000;
  }

  async getSpotPrice(symbol) {
    try {
      const res = await axios.get(`${this.baseURL}/tickers`, {
        params: { symbol },
        timeout: this.timeout
      });
      
      if (res.data.code === '00000' && res.data.data?.[0]?.lastPr) {
        return parseFloat(res.data.data[0].lastPr);
      }
      return null;
    } catch (error) {
      console.error('❌ Bitget Price Error:', error.message);
      return null;
    }
  }

  async getCandles(symbol, interval, limit = 100) {
    try {
      const granularity = GRANULARITY_MAP[interval] || interval;
      if (!granularity) {
        throw new Error(`Unbekannte Granularität: ${interval}`);
      }

      const res = await axios.get(`${this.baseURL}/candles`, {
        params: { 
          symbol, 
          granularity, 
          limit: Math.min(limit, 1000) 
        },
        timeout: this.timeout
      });

      if (res.data.code !== '00000' || !Array.isArray(res.data.data)) {
        return [];
      }

      return res.data.data.map(candle => ({
        timestamp: parseInt(candle[0]),
        open: parseFloat(candle[1]),
        high: parseFloat(candle[2]),
        low: parseFloat(candle[3]),
        close: parseFloat(candle[4]),
        volume: parseFloat(candle[5])
      })).reverse();
      
    } catch (error) {
      console.error(`❌ Bitget Candles Error für ${symbol}:`, error.message);
      return [];
    }
  }

  async getMarketStatus() {
    try {
      const res = await axios.get(`${this.baseURL}/tickers`, {
        params: { symbol: 'BTCUSDT' },
        timeout: this.timeout
      });
      return res.data.code === '00000';
    } catch (error) {
      console.error('❌ Bitget Market Status Error:', error.message);
      return false;
    }
  }
}

module.exports = new BitgetClient();