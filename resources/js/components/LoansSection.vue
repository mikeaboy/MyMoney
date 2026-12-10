<template>
  <div class="rounded-2xl bg-[#11141a] border border-white/5 p-4 sm:p-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between pb-3 sm:pb-4 border-b border-white/5 gap-3">
      <div>
        <div class="text-sm sm:text-base font-bold text-white flex items-center gap-1.5 sm:gap-2">
          <span>📉 貸款負債與月付</span>
          <span class="text-xs font-mono text-rose-400">
            -{{ store.formatMoney(store.loanSummary.totalDebtTwd) }}
          </span>
        </div>
        <div class="text-[11px] sm:text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
          <span>月還款: <strong class="text-zinc-200 font-mono">{{ store.formatMoney(store.loanSummary.monthlyPaymentTwd) }}</strong> /月</span>
          <span v-if="store.stressTestMode" class="text-rose-400 font-semibold">
            (🔥 壓力測試中：較寬限期月增 +{{ store.formatMoney(store.loanSummary.stressDeltaTwd) }})
          </span>
          <span v-else-if="store.loanSummary.graceCount > 0" class="text-emerald-400/90">
            ({{ store.loanSummary.graceCount }} 筆寬限期中 · 期滿後月繳 {{ store.formatMoney(store.loanSummary.postGraceMonthlyPaymentTwd) }})
          </span>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button
          @click="store.stressTestMode = !store.stressTestMode"
          class="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition flex items-center gap-1"
          :class="store.stressTestMode
            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-sm'
            : 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'"
          title="模擬所有寬限期貸款期滿後改為本息攤還之每月現金流壓力"
        >
          <span>🔥</span>
          <span>{{ store.stressTestMode ? '關閉寬限期壓測' : '模擬寬限期結束' }}</span>
        </button>
        <button
          @click="openAddModal"
          class="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 transition flex items-center gap-1 shadow-sm"
        >
          <span>＋</span>
          <span>新增貸款</span>
        </button>
      </div>
    </div>

    <!-- 1. 手機版專屬：卡片清單模式 (md 隱藏) -->
    <div class="block md:hidden divide-y divide-white/5 mt-1">
      <div
        v-for="(item, idx) in store.loanItems"
        :key="item.id || idx"
        class="py-3.5 space-y-2.5"
      >
        <div class="flex items-start justify-between">
          <div>
            <div class="font-bold text-white text-sm flex items-center gap-1.5 flex-wrap">
              <span>{{ item.loanName || item.name }}</span>
              <button
                type="button"
                @click="store.toggleLoanGrace(idx)"
                title="點擊切換「寬限期只繳息 ↔ 本息正常攤還」"
                class="text-[10px] px-2 py-0.5 rounded-lg font-mono border transition cursor-pointer"
                :class="store.calculateLoanDetail(item).isCurrentlyInGrace
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                  : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'"
              >
                ⇄ {{ store.calculateLoanDetail(item).isCurrentlyInGrace ? '寬限期中 (點此切換)' : '本息攤還 (點此切換)' }}
              </button>
            </div>
            <div class="text-xs text-zinc-400 font-mono mt-0.5">
              年利率 {{ Number(item.interestRate || 0).toFixed(2) }}% · {{ item.totalMonths }}期
            </div>
          </div>
          <div class="text-right">
            <div class="font-mono font-bold text-base text-rose-400">
              -{{ store.formatMoney(item.principal) }}
            </div>
            <div class="text-[11px] font-mono text-white font-semibold">
              月繳 {{ store.formatMoney(store.calculateLoanDetail(item).effectiveMonthlyPay) }}
              <span v-if="store.calculateLoanDetail(item).isCustomGracePay" class="text-[9px] text-emerald-400 block">(自訂)</span>
            </div>
          </div>
        </div>

        <div class="text-[11px] text-zinc-500 flex items-center justify-between bg-white/[0.02] px-2.5 py-1.5 rounded-lg border border-white/5">
          <span>寬限期後月繳: <strong class="text-amber-400 font-mono">{{ store.formatMoney(store.calculateLoanDetail(item).postGraceMonthlyPay) }}</strong></span>
          <span>寬限期: {{ item.gracePeriodMonths || 0 }} 月</span>
        </div>

        <!-- 手機大按鈕操作區 -->
        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            @click="openEditModal(item, idx)"
            class="min-h-[36px] px-3.5 py-1.5 text-xs text-zinc-300 hover:text-white bg-white/5 rounded-xl border border-white/5 active:bg-white/10 transition"
          >
            ✏️ 編輯
          </button>
          <button
            @click="removeLoan(idx)"
            class="min-h-[36px] px-3.5 py-1.5 text-xs text-rose-400 bg-rose-500/10 rounded-xl border border-rose-500/20 active:bg-rose-500/20 transition"
          >
            🗑️ 刪除
          </button>
        </div>
      </div>

      <div v-if="store.loanItems.length === 0" class="py-8 text-center text-xs text-zinc-500">
        目前無任何貸款負債項目 🎉
      </div>
    </div>

    <!-- 2. 電腦版專屬：完整表格 (md 顯示) -->
    <div class="hidden md:block overflow-x-auto mt-3">
      <table class="w-full text-left text-xs">
        <thead>
          <tr class="text-zinc-500 border-b border-white/5">
            <th class="py-2.5 px-3">貸款名稱</th>
            <th class="py-2.5 px-3 text-right">剩餘貸款本金</th>
            <th class="py-2.5 px-3 text-right">年利率</th>
            <th class="py-2.5 px-3 text-right">總期數 / 寬限期</th>
            <th class="py-2.5 px-3 text-right">寬限期內月繳</th>
            <th class="py-2.5 px-3 text-right">寬限期後月繳</th>
            <th class="py-2.5 px-3 text-right">目前每月應付</th>
            <th class="py-2.5 px-3 text-center">操作</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-white/5 text-zinc-300">
          <tr v-for="(item, idx) in store.loanItems" :key="item.id || idx" class="hover:bg-white/[0.02]">
            <td class="py-3 px-3 font-medium text-white">
              <div>{{ item.loanName || item.name }}</div>
              <button
                type="button"
                @click="store.toggleLoanGrace(idx)"
                title="點擊切換「寬限期只繳息 ↔ 本息正常攤還」"
                class="mt-1 inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md border transition cursor-pointer"
                :class="store.calculateLoanDetail(item).isCurrentlyInGrace
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                  : 'bg-white/5 text-zinc-400 border-white/10 hover:text-white hover:bg-white/10'"
              >
                <span>⇄</span>
                <span>{{ store.calculateLoanDetail(item).isCurrentlyInGrace ? '寬限期履約中 (點擊切換)' : '本息正常攤還中 (點擊切換)' }}</span>
              </button>
            </td>
            <td class="py-3 px-3 text-right font-mono font-bold text-rose-400">
              -{{ store.formatMoney(item.principal) }}
            </td>
            <td class="py-3 px-3 text-right font-mono text-zinc-400">
              {{ Number(item.interestRate || 0).toFixed(2) }}%
            </td>
            <td class="py-3 px-3 text-right font-mono text-zinc-400">
              {{ item.totalMonths }} 期 / {{ item.gracePeriodMonths || 0 }} 月
            </td>
            <td class="py-3 px-3 text-right font-mono text-zinc-400">
              {{ store.formatMoney(store.calculateLoanDetail(item).graceMonthlyPay) }}
              <div v-if="store.calculateLoanDetail(item).isCustomGracePay" class="text-[10px] text-emerald-400 font-sans">
                (自訂金額)
              </div>
            </td>
            <td class="py-3 px-3 text-right font-mono text-amber-400 font-medium">
              {{ store.formatMoney(store.calculateLoanDetail(item).postGraceMonthlyPay) }}
            </td>
            <td class="py-3 px-3 text-right font-mono font-bold text-white">
              {{ store.formatMoney(store.calculateLoanDetail(item).effectiveMonthlyPay) }}
            </td>
            <td class="py-3 px-3 text-center">
              <div class="inline-flex items-center gap-1.5">
                <button
                  @click="openEditModal(item, idx)"
                  class="px-2.5 py-1 text-[11px] text-zinc-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition"
                >
                  編輯
                </button>
                <button
                  @click="removeLoan(idx)"
                  class="px-2.5 py-1 text-[11px] text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                >
                  刪除
                </button>
              </div>
            </td>
          </tr>
          <tr v-if="store.loanItems.length === 0">
            <td colspan="8" class="py-8 text-center text-zinc-500">目前無任何貸款負債項目 🎉</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 自訂彈窗 -->
    <AssetEditorModal
      :is-open="modalOpen"
      type="loan"
      :is-editing="isEditing"
      :edit-item="currentItem"
      :edit-index="currentIndex"
      @close="modalOpen = false"
      @save="modalOpen = false"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useFinancialStore } from '../stores/useFinancialStore';
import AssetEditorModal from './AssetEditorModal.vue';

const store = useFinancialStore();

const modalOpen = ref(false);
const isEditing = ref(false);
const currentItem = ref(null);
const currentIndex = ref(-1);

function openAddModal() {
  isEditing.value = false;
  currentItem.value = {
    name: '',
    loanName: '',
    principal: 5000000,
    interestRate: 2.15,
    totalMonths: 360,
    gracePeriodMonths: 36,
    remainingMonths: 360,
    isGraceActive: true,
    customGraceMonthlyPay: '',
  };
  currentIndex.value = -1;
  modalOpen.value = true;
}

function openEditModal(item, index) {
  isEditing.value = true;
  currentItem.value = { ...item };
  currentIndex.value = index;
  modalOpen.value = true;
}

function removeLoan(index) {
  if (confirm('確定要刪除此筆貸款紀錄嗎？')) {
    store.markRecordDeleted(store.loanItems[index]);
    store.loanItems.splice(index, 1);
    store.triggerAutoSave();
  }
}
</script>
