// test-connections.js - Connection Testing Tool
require('dotenv').config();
const axios = require('axios');
const { getSpotPrice, getCandles } = require('./bitgetClient');

async function testConnections() {
  console.log('🧪 Teste alle Verbindungen...\n');

  // Telegram Test
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    try {
      const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getMe`;
      const response = await axios.get(url, { timeout: 10000 });
      console.log('✅ Telegram: OK - Bot:', response.data.result.username);
    } catch (error) {
      console.log('❌ Telegram: FEHLER -', error.response?.data?.description || error.message);
    }
  } else {
    console.log('⚠️ Telegram: Nicht konfiguriert');
  }

  // DeepSeek Test
  if (process.env.DEEPSEEK_API_KEY) {
    try {
      const response = await axios.post('https://api.deepseek.com/chat/completions', {
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Test' }],
        max_tokens: 5
      }, {
        headers: { 
          'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 10000
      });
      console.log('✅ DeepSeek: OK');
    } catch (error) {
      console.log('❌ DeepSeek: FEHLER -', error.response?.data?.message || error.message);
    }
  } else {
    console.log('⚠️ DeepSeek: Nicht konfiguriert');
  }

  // Bitget Test
  try {
    console.log('\n🔍 Teste Bitget API...');
    const price = await getSpotPrice('BTCUSDT');
    if (price !== null) {
      console.log('✅ Bitget Price: OK - $' + price);
    } else {
      console.log('❌ Bitget Price: FEHLER');
    }

    const candles = await getCandles('BTCUSDT', '15min', 2);
    if (candles.length > 0) {
      console.log('✅ Bitget Candles: OK -', candles.length, 'candles received');
    } else {
      console.log('❌ Bitget Candles: FEHLER - Keine Candles erhalten');
    }
  } catch (error) {
    console.log('❌ Bitget: FEHLER -', error.message);
  }

  console.log('\n✅ Alle Tests abgeschlossen');
}

testConnections();