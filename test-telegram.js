// test-telegram.js - Einfacher Telegram Test
require('dotenv').config();
const axios = require('axios');

async function testTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  console.log('🔍 Teste Telegram Konfiguration...');
  console.log('Token vorhanden:', !!token);
  console.log('Chat ID vorhanden:', !!chatId);

  if (!token || !chatId) {
    console.log('❌ FEHLER: Token oder Chat ID fehlt');
    console.log('👉 Setze TELEGRAM_BOT_TOKEN und TELEGRAM_CHAT_ID in Railway');
    return;
  }

  try {
    // Test 1: Bot Token validieren
    console.log('\n🧪 Teste Bot Token...');
    const botInfo = await axios.get(`https://api.telegram.org/bot${token}/getMe`);
    console.log('✅ Bot Token OK:', botInfo.data.result.username);

    // Test 2: Nachricht senden
    console.log('🧪 Teste Nachricht senden...');
    const message = await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text: '🤖 Testnachricht vom Arena Alpha Bot!',
      parse_mode: 'HTML'
    });

    console.log('✅ Nachricht gesendet!');
    console.log('🎉 Telegram ist korrekt konfiguriert!');

  } catch (error) {
    console.log('❌ FEHLER:');
    
    if (error.response?.status === 401) {
      console.log('   - Ungültiger Bot Token');
      console.log('   - Erstelle einen neuen Bot mit @BotFather');
    } else if (error.response?.status === 400) {
      console.log('   - Ungültige Chat ID');
      console.log('   - Sende eine Nachricht an den Bot und hole die Chat ID von:');
      console.log(`     https://api.telegram.org/bot${token}/getUpdates`);
    } else {
      console.log('   - Unbekannter Fehler:', error.message);
    }
  }
}

testTelegram();