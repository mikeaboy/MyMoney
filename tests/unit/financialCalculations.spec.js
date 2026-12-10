import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useFinancialStore } from '../../resources/js/stores/useFinancialStore';

describe('財務核心計算與試算引擎 (Financial Calculations & ViewModel)', () => {
  let store;

  beforeEach(() => {
    setActivePinia(createPinia());
    store = useFinancialStore();
  });

  describe('1. 貸款與寬限期計算 (calculateLoanDetail & loanSummary)', () => {
    it('應正確計算標準本息平均攤還之月付金額 (無寬限期)', () => {
      // 本金 10,000,000，年利率 2.15%，期限 30 年 (360 個月)
      const loan = {
        id: 'loan_1',
        name: '首購房貸',
        principal: 10000000,
        interestRate: 2.15,
        totalMonths: 360,
        gracePeriodMonths: 0,
        remainingMonths: 360,
      };

      const detail = store.calculateLoanDetail(loan);

      // 標準 PMT 公式：10000000 * (0.0215/12 * (1 + 0.0215/12)^360) / ((1 + 0.0215/12)^360 - 1) ≈ 37,700
      expect(detail.principal).toBe(10000000);
      expect(detail.isCurrentlyInGrace).toBe(false);
      expect(Math.round(detail.postGraceMonthlyPay)).toBeCloseTo(37700, -2);
      expect(Math.round(detail.currentActualMonthlyPay)).toBeCloseTo(37700, -2);
      expect(Math.round(detail.effectiveMonthlyPay)).toBeCloseTo(37700, -2);
    });

    it('處於寬限期內時，應僅繳納利息', () => {
      // 本金 12,000,000，年利率 2%，期限 360 個月，寬限期 36 個月，剩餘期數 350 個月 (處於寬限期)
      const loan = {
        id: 'loan_grace',
        name: '新青安寬限期房貸',
        principal: 12000000,
        interestRate: 2.0,
        totalMonths: 360,
        gracePeriodMonths: 36,
        remainingMonths: 350,
      };

      const detail = store.calculateLoanDetail(loan);

      expect(detail.isCurrentlyInGrace).toBe(true);
      // 利息 = 12,000,000 * (0.02 / 12) = 20,000
      expect(Math.round(detail.graceMonthlyPay)).toBe(20000);
      expect(Math.round(detail.currentActualMonthlyPay)).toBe(20000);
      // 寬限期過後以剩餘 324 個月攤還，月付金額應明顯大於 20,000
      expect(detail.postGraceMonthlyPay).toBeGreaterThan(45000);
    });

    it('自訂寬限期月付金應被優先採用', () => {
      const loan = {
        id: 'loan_custom',
        name: '特殊協商房貸',
        principal: 5000000,
        interestRate: 2.5,
        totalMonths: 240,
        gracePeriodMonths: 24,
        remainingMonths: 230,
        customGraceMonthlyPay: 8888,
      };

      const detail = store.calculateLoanDetail(loan);
      expect(detail.isCustomGracePay).toBe(true);
      expect(detail.graceMonthlyPay).toBe(8888);
      expect(detail.currentActualMonthlyPay).toBe(8888);
    });

    it('啟動壓力測試模式 (stressTestMode) 時，有效月付金應立即切換為寬限期後之本息月付', () => {
      const loan = {
        id: 'loan_stress',
        name: '青安房貸',
        principal: 10000000,
        interestRate: 2.2,
        totalMonths: 360,
        gracePeriodMonths: 60,
        remainingMonths: 330, // 處於寬限期內
      };

      store.loanItems = [loan];

      // 一般模式：目前應繳利息
      store.stressTestMode = false;
      const normalPay = store.loanSummary.monthlyPaymentTwd;
      expect(Math.round(normalPay)).toBeCloseTo(10000000 * (0.022 / 12), -1);

      // 壓力模式：模擬寬限期結束後，直接飆升為本息攤還
      store.stressTestMode = true;
      const stressedPay = store.loanSummary.monthlyPaymentTwd;
      expect(stressedPay).toBeGreaterThan(normalPay * 1.8);
    });

    it('單筆貸款寬限期一鍵切換 (toggleLoanGrace) 應即時更新還款階段與月付金，且相容舊版欄位', () => {
      // 模擬舊版雲端結構 (remainingPrincipal, currentPhase: 'grace', graceMonths, graceMonthlyPayment)
      const legacyLoan = {
        id: 'legacy_l1',
        loanName: '舊版新青安房貸',
        remainingPrincipal: 8000000,
        currentPhase: 'grace',
        graceMonths: 36,
        graceMonthlyPayment: 11833,
        stage1Months: 24,
        stage2Months: 300,
        interestRate: 1.775,
        remainingMonths: 360,
      };

      store.loanItems = [legacyLoan];
      expect(store.loanSummary.totalDebtTwd).toBe(8000000);
      expect(store.loanSummary.monthlyPaymentTwd).toBe(11833);
      expect(store.loanSummary.graceCount).toBe(1);

      // 一鍵切換為「本息正常攤還中」
      store.toggleLoanGrace(0);
      expect(store.calculateLoanDetail(store.loanItems[0]).isCurrentlyInGrace).toBe(false);
      expect(store.loanSummary.graceCount).toBe(0);
      expect(store.loanSummary.monthlyPaymentTwd).toBeGreaterThan(28000);

      // 再次一鍵切換回「寬限期履約中」
      store.toggleLoanGrace('legacy_l1');
      expect(store.calculateLoanDetail(store.loanItems[0]).isCurrentlyInGrace).toBe(true);
      expect(store.loanSummary.monthlyPaymentTwd).toBe(11833);
    });
  });

  describe('2. 資產、負債與總淨值彙整 (Gross Assets, Liabilities & Net Worth)', () => {
    it('匯入舊版備份欄位 (symbol / avgCost / platform / surrenderValue / remainingPrincipal) 應自動正規化並精確彙整', () => {
      const legacyJson = JSON.stringify({
        stockAssets: [
          { id: 's_legacy', symbol: '2330.TW', broker: '富邦證券', shares: 1000, avgCost: 780, price: 1050, currency: 'TWD' },
        ],
        cryptoAssets: [
          { id: 'c_legacy', platform: 'Binance', symbol: 'MYCOIN', amount: 100, customPriceUsd: 2.5 },
        ],
        insuranceAssets: [
          { id: 'i_legacy', company: '富邦人壽', policyName: '儲蓄保單', currency: 'TWD', surrenderValue: 300000, declaredRate: 2.5 },
        ],
        loanItems: [
          { id: 'l_legacy', loanName: '首購房貸', remainingPrincipal: 5000000, interestRate: 2.15, graceMonths: 36, stage1Months: 324 },
        ],
      });

      store.fxRates.USD.rateToTwd = 32.0;
      const res = store.importBackupJson(legacyJson);

      expect(res.success).toBe(true);
      expect(store.stockAssets[0].ticker).toBe('2330.TW');
      expect(store.stockAssets[0].costPrice).toBe(780);
      expect(store.stockAssets[0].currentPrice).toBe(1050);
      expect(store.stockSummary.totalTwd).toBe(1050000);

      expect(store.cryptoAssets[0].walletName).toBe('Binance');
      expect(store.cryptoSummary.totalTwd).toBe(100 * 2.5 * 32.0);

      expect(store.insuranceAssets[0].cashValue).toBe(300000);
      expect(store.insuranceAssets[0].annualReturnRate).toBe(2.5);
      expect(store.insuranceSummary.totalCashValueTwd).toBe(300000);

      expect(store.loanItems[0].name).toBe('首購房貸');
      expect(store.loanItems[0].principal).toBe(5000000);
      expect(store.loanItems[0].totalMonths).toBe(360);
    });
    it('應正確換算多幣別銀行存款並統計預估年息', () => {
      store.fxRates.USD.rateToTwd = 32.0;
      store.bankAssets = [
        { id: 'b1', bankName: '國泰', currency: 'TWD', balance: 500000, interestRate: 1.5 },
        { id: 'b2', bankName: '玉山美金', currency: 'USD', balance: 10000, interestRate: 3.5 },
      ];

      // 總存款 TWD = 500,000 + (10,000 * 32) = 820,000
      expect(store.bankSummary.totalTwd).toBe(820000);

      // 年利息 = (500000 * 0.015) + (320000 * 0.035) = 7500 + 11200 = 18700
      expect(Math.round(store.bankSummary.annualInterestTwd)).toBe(18700);
    });

    it('應正確計算股票市值與未實現獲利率', () => {
      store.stockAssets = [
        {
          id: 's1',
          code: '2330',
          name: '台積電',
          marketType: 'TW',
          currency: 'TWD',
          shares: 1000,
          costPrice: 900,
          currentPrice: 1000,
        },
      ];

      expect(store.stockSummary.totalTwd).toBe(1000000);
      expect(store.stockSummary.totalCostTwd).toBe(900000);
      expect(store.stockSummary.totalProfitTwd).toBe(100000);
      expect(Math.round(store.stockSummary.profitRatePct)).toBe(11); // 100000 / 900000 ≈ 11.11%
    });

    it('總淨值應精準等於總資產減去總負債 (含房貸與信用卡)', () => {
      store.bankAssets = [{ id: 'b1', balance: 2000000, currency: 'TWD' }];
      store.loanItems = [{ id: 'l1', principal: 1500000, interestRate: 2.0, totalMonths: 120, remainingMonths: 120 }];
      store.creditCardItems = [
        { id: 'c1', currentDueAmount: 30000, remainingInstallmentAmount: 20000 },
      ];

      expect(store.totalGrossAssetsTwd).toBe(2000000);
      // 總負債 = 1,500,000 + 30,000 + 20,000 = 1,550,000
      expect(store.totalLiabilitiesTwd).toBe(1550000);
      // 總淨值 = 2,000,000 - 1,550,000 = 450,000
      expect(store.totalNetWorthTwd).toBe(450000);
    });
  });

  describe('3. 現金流分析與安全水位評估 (Cashflow & Water Level Health)', () => {
    it('應正確統計每月淨現金流與備用金支撐月數', () => {
      store.bankAssets = [{ id: 'b1', balance: 600000, currency: 'TWD' }];
      store.recurringIncomes = [{ id: 'i1', name: '本業薪資', amount: 80000 }];
      store.recurringExpenses = [{ id: 'e1', name: '生活基本開銷', amount: 30000 }];
      store.loanItems = [{
        id: 'l1',
        principal: 3000000,
        interestRate: 2.0,
        totalMonths: 240,
        remainingMonths: 240,
        gracePeriodMonths: 0,
      }];

      const cashflow = store.cashflowSummary;
      expect(cashflow.monthlyTotalIncome).toBeGreaterThanOrEqual(80000);
      expect(cashflow.monthlyLivingExpense).toBe(30000);
      expect(cashflow.netMonthlyCashflow).toBe(cashflow.monthlyTotalIncome - cashflow.monthlyTotalExpense);
      expect(cashflow.emergencyMonthsCovered).toBeGreaterThan(10); // 600,000 / 每月支出

      // 安全水位評估 (三個指標皆應符合標準)
      const health = store.waterLevelHealth;
      expect(health.cfOk).toBe(true);
      expect(health.bankOk).toBe(true);
      expect(health.dsrOk).toBe(true);
    });
  });
});
