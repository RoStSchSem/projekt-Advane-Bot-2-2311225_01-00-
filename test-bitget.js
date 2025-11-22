const { getSpotPrice, getCandles } = require('./bitgetClient');

async function test() {
  console.log('🔍 Teste Bitget API mit BTCUSDT...');
  
  try {
    const price = await getSpotPrice('BTCUSDT');
    console.log('✅ Preis:', price);

    const candles = await getCandles('BTCUSDT', '15min', 5);
    console.log('✅ Anzahl Candles:', candles.length);
    
    if (candles.length > 0) {
      console.log('📊 Letzte 3 Candles:');
      candles.slice(-3).forEach((candle, index) => {
        console.log(`   ${index + 1}. Close: $${candle.close}, Time: ${new Date(candle.timestamp).toLocaleString()}`);
      });
    } else {
      console.log('❌ Keine Candles erhalten');
    }
  } catch (error) {
    console.error('💥 Test fehlgeschlagen:', error.message);
  }
}

test();