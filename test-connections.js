// test-connections.js - Connection Testing Tool
require('dotenv').config();
const axios = require('axios');

async function testConnections() {
  console.log('🧪 Teste alle Verbindungen...\n');

  // Telegram Test
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    try {
      const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getMe`;
      await axios.get(url, { timeout: 10000 });
      console.log('✅ Telegram: OK');
    } catch (error) {
      console.log('❌ Telegram: FEHLER - Token oder Chat ID ungültig');
    }
  } else {
    console.log('⚠️ Telegram: Nicht konfiguriert');
  }

  // DeepSeek Test
  if (process.env.DEEPSEEK_API_KEY) {
    try {
      await axios.post('https://api.deepseek.com/chat/completions', {
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Test' }],
        max_tokens: 5
      }, {
        headers: { 'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}` },
        timeout: 10000
      });
      console.log('✅ DeepSeek: OK');
    } catch (error) {
      console.log('❌ DeepSeek: FEHLER - API Key ungültig');
    }
  } else {
    console.log('⚠️ DeepSeek: Nicht konfiguriert');
  }

  // Bitget Test
  try {
    const res = await axios.get('https://api.bitget.com/api/v2/spot/market/tickers', {
      params: { symbol: 'BTCUSDT' },
      timeout: 10000
    });
    if (res.data.code === '00000') {
      console.log('✅ Bitget: OK');
    } else {
      console.log('❌ Bitget: API Fehler');
    }
  } catch (error) {
    console.log('❌ Bitget: Verbindungsfehler');
  }

  console.log('\n✅ Alle Tests abgeschlossen');
}

testConnections();