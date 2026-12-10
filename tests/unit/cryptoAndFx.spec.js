import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useFinancialStore } from '../../resources/js/stores/useFinancialStore';

describe('加密貨幣與多幣別換算引擎 (Crypto & Foreign Exchange Rates)', () => {
  let store;

  beforeEach(() => {
    setActivePinia(createPinia());
    store = useFinancialStore();
  });

  describe('1. 加密貨幣定價與自訂行情保底 (getCryptoPriceUsd)', () => {
    it('穩定幣 (USDT, USDC, USD) 報價應恆為 1.0 USD', () => {
      expect(store.getCryptoPriceUsd('USDT')).toBe(1.0);
      expect(store.getCryptoPriceUsd('usdc')).toBe(1.0);
      expect(store.getCryptoPriceUsd('USD')).toBe(1.0);
    });

    it('主流行情字典中的幣種應回傳即時報價', () => {
      store.cryptoQuotes.BTC = { symbol: 'BTC', priceUsd: 95000.0 };
      expect(store.getCryptoPriceUsd('BTC')).toBe(95000.0);
    });

    it('當遭遇網路無行情報價之冷門小幣時，應正確回退採用 customPriceUsd 保底', () => {
      const customCoin = {
        symbol: 'RARECOIN',
        customPriceUsd: 12.34,
      };

      // 字典無此幣，應採用 customPriceUsd
      const price = store.getCryptoPriceUsd('RARECOIN', customCoin);
      expect(price).toBe(12.34);
    });
  });

  describe('2. 加密貨幣折合新台幣換算 (convertCryptoToTwd & cryptoSummary)', () => {
    it('應正確將加密貨幣依美元匯率折算為新台幣', () => {
      store.fxRates.USD.rateToTwd = 32.5;
      store.cryptoQuotes.ETH = { symbol: 'ETH', priceUsd: 3000.0 };

      // 2 顆 ETH = 6,000 USD * 32.5 = 195,000 TWD
      const twd = store.convertCryptoToTwd(2, 'ETH');
      expect(twd).toBe(195000);
    });

    it('加密貨幣清單應正確加總總 USDT 與總 TWD 估值', () => {
      store.fxRates.USD.rateToTwd = 32.0;
      store.cryptoQuotes.SOL = { symbol: 'SOL', priceUsd: 200.0 };

      store.cryptoAssets = [
        { id: 'c1', symbol: 'USDT', amount: 5000 },
        { id: 'c2', symbol: 'SOL', amount: 10 }, // 10 * 200 = 2000 USD
      ];

      // 總估值 USD = 5000 + 2000 = 7000 USD
      // 總折合 TWD = 7000 * 32 = 224,000 TWD
      expect(store.cryptoSummary.totalUsdt).toBe(7000);
      expect(store.cryptoSummary.totalTwd).toBe(224000);
    });
  });
});

