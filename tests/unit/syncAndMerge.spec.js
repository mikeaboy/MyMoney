import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useFinancialStore } from '../../resources/js/stores/useFinancialStore';
import { useAuthStore } from '../../resources/js/stores/useAuthStore';

describe('雙向資料同步與衝突合併引擎 (Sync & Merge Engine)', () => {
  let store;

  beforeEach(() => {
    setActivePinia(createPinia());
    store = useFinancialStore();
  });

  describe('1. 項目級時間戳記智慧合併 (mergeRecordArray)', () => {
    it('當本地單筆紀錄較新時，應採用本地紀錄並標記需要同步回雲端', () => {
      const cloudItem = { id: 'bank_1', bankName: '台新', balance: 100000, updatedAt: 1000 };
      const localItem = { id: 'bank_1', bankName: '台新 (已存入5萬)', balance: 150000, updatedAt: 2000 };

      const result = store.mergeRecordArray([localItem], [cloudItem], {});

      expect(result.mergedList).toHaveLength(1);
      expect(result.mergedList[0].balance).toBe(150000);
      expect(result.mergedList[0].bankName).toBe('台新 (已存入5萬)');
      expect(result.hasDiffFromCloud).toBe(true);
    });

    it('當雲端單筆紀錄較新時，應採用雲端紀錄且不強制覆寫雲端', () => {
      const cloudItem = { id: 'bank_2', bankName: '玉山', balance: 300000, updatedAt: 5000 };
      const localItem = { id: 'bank_2', bankName: '玉山', balance: 200000, updatedAt: 3000 };

      const result = store.mergeRecordArray([localItem], [cloudItem], {});

      expect(result.mergedList).toHaveLength(1);
      expect(result.mergedList[0].balance).toBe(300000);
      expect(result.hasDiffFromCloud).toBe(false);
    });

    it('本地離線新增之項目，應無損併入並標記需上傳雲端', () => {
      const cloudList = [{ id: 'stock_1', code: '2330', shares: 1000, updatedAt: 1000 }];
      const localList = [
        { id: 'stock_1', code: '2330', shares: 1000, updatedAt: 1000 },
        { id: 'stock_new', code: '0050', shares: 2000, updatedAt: 1500 }, // 本地新買入
      ];

      const result = store.mergeRecordArray(localList, cloudList, {});

      expect(result.mergedList).toHaveLength(2);
      expect(result.mergedList.some(item => item.code === '0050')).toBe(true);
      expect(result.hasDiffFromCloud).toBe(true);
    });

    it('遇 Tombstone (墓碑標記) 時，應徹底剔除已刪除之紀錄，防止歷史快取復活', () => {
      const cloudList = [
        { id: 'loan_old', name: '已結清信貸', principal: 500000, updatedAt: 1000 },
        { id: 'loan_active', name: '房貸', principal: 8000000, updatedAt: 1000 },
      ];
      const localList = [
        { id: 'loan_active', name: '房貸', principal: 8000000, updatedAt: 1000 },
      ];
      // 本地在時間 1500 刪除了 loan_old
      const tombstoneMap = { loan_old: 1500 };

      const result = store.mergeRecordArray(localList, cloudList, tombstoneMap);

      expect(result.mergedList).toHaveLength(1);
      expect(result.mergedList[0].id).toBe('loan_active');
      expect(result.mergedList.some(item => item.id === 'loan_old')).toBe(false);
      // 雲端原本有此筆，現在被墓碑清除，因此需要標記回寫雲端
      expect(result.hasDiffFromCloud).toBe(true);
    });
  });

  describe('2. 全域狀態合併與墓碑聚合 (mergeFinancialStates)', () => {
    it('應正確聯集兩端的 deletedRecords 墓碑並維持最新刪除時間', () => {
      const localState = {
        lastSavedTs: 2000,
        deletedRecords: { item_a: 1000, item_b: 3000 },
        bankAssets: [],
      };
      const cloudState = {
        lastSavedTs: 1500,
        deletedRecords: { item_a: 1500, item_c: 800 },
        bankAssets: [],
      };

      const { merged, needUploadToCloud } = store.mergeFinancialStates(localState, cloudState);

      expect(merged.deletedRecords.item_a).toBe(1500); // 雲端較新
      expect(merged.deletedRecords.item_b).toBe(3000); // 本地較新
      expect(merged.deletedRecords.item_c).toBe(800);  // 雲端獨有
      expect(needUploadToCloud).toBe(true); // 本地 item_b 較新，需要回傳雲端
    });

    it('刪除當日快照 (deleteSnapshot) 不應被自動存檔原地重建復活，且手動記錄快照可正常恢復', () => {
      const authStore = useAuthStore();
      authStore.setGoogleUser({ id: 'u1', email: 'test@example.com', name: 'Tester' });

      store.bankAssets = [{ id: 'b1', balance: 500000, currency: 'TWD' }];
      const created = store.recordSnapshot('今日結算');
      expect(store.historicalSnapshots).toHaveLength(1);

      // 執行刪除快照 (支援以 ID 刪除)
      const deleted = store.deleteSnapshot(created.id);
      expect(deleted).toBe(true);
      // 驗證 triggerAutoSave 不會把剛刪除的當日快照原地加回來
      expect(store.historicalSnapshots).toHaveLength(0);

      // 即使後續修改資產觸發 triggerAutoSave，當日已手動刪除的快照也不應偷偷復活
      store.bankAssets[0].balance = 550000;
      store.triggerAutoSave();
      expect(store.historicalSnapshots).toHaveLength(0);

      // 若使用者主動點擊「手動記錄當前快照」，則應清除墓碑並成功建立
      store.recordSnapshot('重新手動建立');
      expect(store.historicalSnapshots).toHaveLength(1);
    });

    it('刪除歷史快照後與 Google Drive 雙向合併時，雲端舊快照應被墓碑攔截不復活', () => {
      store.historicalSnapshots = [
        { id: 'snap_20261015', month: '2026-10', date: '2026/10/15', netWorthTwd: 2500000, updatedAt: 1000 },
      ];
      store.deleteSnapshot('snap_20261015');
      expect(store.historicalSnapshots).toHaveLength(0);

      const localState = {
        lastSavedTs: Date.now(),
        deletedRecords: { ...store.deletedRecords },
        historicalSnapshots: [],
      };
      const cloudState = {
        lastSavedTs: 1000,
        deletedRecords: {},
        historicalSnapshots: [
          { id: 'snap_20261015', month: '2026-10', date: '2026/10/15', netWorthTwd: 2500000, updatedAt: 1000 },
        ],
      };

      const { merged, needUploadToCloud } = store.mergeFinancialStates(localState, cloudState);
      expect(merged.historicalSnapshots).toHaveLength(0);
      expect(needUploadToCloud).toBe(true);
    });
  });
});

