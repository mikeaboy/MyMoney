import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useFinancialStore } from '../../resources/js/stores/useFinancialStore';
import { useAuthStore } from '../../resources/js/stores/useAuthStore';

describe('未登入隨機假資料防護與零儲存守護機制 (Mock State & Persistence Guard)', () => {
  let store;
  let authStore;

  beforeEach(() => {
    setActivePinia(createPinia());
    store = useFinancialStore();
    authStore = useAuthStore();
    localStorage.clear();
  });

  describe('1. 隨機假資料產生器 (generateRandomMockState)', () => {
    it('應產生具備多樣化結構之隨機資產與收支項目', () => {
      const mock1 = store.generateRandomMockState();
      const mock2 = store.generateRandomMockState();

      expect(Array.isArray(mock1.bankAssets)).toBe(true);
      expect(mock1.bankAssets.length).toBeGreaterThan(0);
      expect(Array.isArray(mock1.stockAssets)).toBe(true);
      expect(Array.isArray(mock1.loanItems)).toBe(true);
      expect(mock1.loanItems.length).toBeGreaterThan(0);

      const totalBank1 = mock1.bankAssets.reduce((sum, b) => sum + b.balance, 0);
      const totalBank2 = mock2.bankAssets.reduce((sum, b) => sum + b.balance, 0);
      expect(totalBank1).toBeGreaterThan(0);
      expect(totalBank2).toBeGreaterThan(0);
    });
  });

  describe('2. 訪客未登入零儲存守護 (Zero-Persistence Guard)', () => {
    it('未登入時呼叫 saveState() 應立即攔截且不寫入真實快取鍵 mymoney_local_backup_v2', async () => {
      authStore.currentUser = null;
      expect(authStore.isLoggedIn).toBe(false);

      store.bankAssets = [{ id: 'fake_bank', balance: 99999999, currency: 'TWD' }];

      const result = await store.saveState();

      expect(result).toBe(false);
      expect(localStorage.getItem('mymoney_local_backup_v2')).toBeNull();
      expect(localStorage.getItem('mymoney_pending_drive_sync')).toBeNull();
      expect(authStore.syncStatus).toContain('訪客展示模式');
    });

    it('未登入時呼叫 triggerAutoSave() 應立即終止，絕對不覆蓋既有本地備份', () => {
      authStore.currentUser = null;
      expect(authStore.isLoggedIn).toBe(false);

      localStorage.setItem('mymoney_local_backup_v2', JSON.stringify({ realUser: true }));

      store.triggerAutoSave();

      const savedData = JSON.parse(localStorage.getItem('mymoney_local_backup_v2'));
      expect(savedData.realUser).toBe(true);
      expect(authStore.syncStatus).toContain('訪客展示模式');
    });

    it('手動 JSON 備份匯入應完整支援蝦皮商業投資 (shopeeData) 與舊版欄位正規化', () => {
      const sampleBackup = JSON.stringify({
        stockAssets: [{ id: 's1', symbol: '2330.TW', shares: 1000, avgCost: 800, currentPrice: 2230 }],
        shopeeData: {
          totalInvestedTwd: 200000,
          totalWithdrawnTwd: 50000,
          currentAccountBalanceTwd: 210000,
          cashflowRecords: [{ id: 'sp1', date: '2026/11/01', type: 'in', amount: 200000 }],
          snapshots: [],
        },
      });

      const res = store.importBackupJson(sampleBackup);
      expect(res.success).toBe(true);
      expect(store.stockAssets[0].ticker).toBe('2330.TW');
      expect(store.stockAssets[0].costPrice).toBe(800);
      expect(store.shopeeSummary.currentValue).toBe(210000);
      expect(store.shopeeSummary.totalProfit).toBe(60000);
    });
  });
});
