// test-multi-symbols.js - Teste mehrere Coins
const { getSpotPrice, getCandles } = require('./bitgetClient');

const testSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'DOTUSDT'];

async function testAllSymbols() {
  console.log('🧪 Teste mehrere Krypto-Symbole...\n');
  
  for (const symbol of testSymbols) {
    try {
      console.log(`🔍 Teste ${symbol}...`);
      
      const price = await getSpotPrice(symbol);
      const candles = await getCandles(symbol, '15min', 3);
      
      if (price !== null) {
        console.log(`✅ ${symbol}: $${price.toFixed(2)} | ${candles.length} Candles`);
        if (candles.length > 0) {
          console.log(`   Letzte Candle: $${candles[candles.length-1].close}`);
        }
      } else {
        console.log(`❌ ${symbol}: Keine Daten`);
      }
      
      console.log('---');
      
    } catch (error) {
      console.log(`💥 ${symbol}: Fehler - ${error.message}`);
    }
    
    // Kurze Pause zwischen Requests
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  console.log('✅ Alle Symbol-Tests abgeschlossen');
}

testAllSymbols();