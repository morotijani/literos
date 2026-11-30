/**
 * LITEROS — Frontend Application Engine
 * Handles State, POS Cart, Modifier Dialogs, KDS Live Timers, Floor Map,
 * Menu Studio, Staff Leaderboard, Multi-Branch Switcher, and Company HQ.
 */

const LiterosApp = (() => {
    const state = {
        appEnv: window.LITEROS_APP_ENV || 'development',
        isProduction: Boolean(window.LITEROS_IS_PRODUCTION),
        driver: 'mysql',
        theme: 'light',
        activeTab: 'pos',
        activeBranchId: 1,
        activeStaff: null,
        company: {},
        branches: [],
        branchMetrics: [],
        categories: [],
        menuItems: [],
        staff: [],
        tables: [],
        orders: [],
        expenditures: [],
        expenditureSummary: {},
        coffers: [],
        coffersSummary: {},
        shifts: [],

        // POS Filters & Cart
        posCategoryId: 'all',
        posSearch: '',
        cart: [],
        orderType: 'Dine-In',
        selectedTableId: '',
        customerName: 'Walk-in Guest',
        guestsCount: 2,
        discountPercent: 0,
        tipAmount: 0,
        paymentMethod: 'Cash',
        paymentStatus: 'Paid',
        orderNotes: '',

        // Floor Zone Filter
        floorZone: 'all',

        // Menu Filter & Modal Visual State
        menuCategoryFilter: 'all',
        menuSearch: '',
        menuVisualMode: 'emoji',
        menuImageUploading: false,

        // Sales History Filter
        salesStatusFilter: 'all',
        salesSearch: '',

        // Expenditures Filter
        expCategoryFilter: 'all',
        expMethodFilter: 'all',
        expSearch: '',

        // Finance & Coffers Filter
        coffersPurposeFilter: 'all',
        coffersYearFilter: 'all',
        coffersChannelFilter: 'all',
        coffersSearch: '',

        // Login Credentials Branch Filter
        loginBranchFilter: 'all',

        // Active modal item for modifiers
        pendingMenuItem: null,
        selectedModifiers: []
    };

    // =========================================================================
    // ROLE-BASED ACCESS CONTROL (RBAC) MATRIX & API UTILITIES
    // =========================================================================
    const ROLE_PERMISSIONS = {
        Admin: {
            label: 'Executive Owner / Admin (Full Access)',
            tabs: ['pos', 'kds', 'tables', 'sales', 'expenditures', 'coffers', 'reports', 'menu', 'staff', 'branches', 'company'],
            defaultTab: 'pos',
            canSettlePayment: true,
            canApplyDiscount: true,
            canManageMenu: true,
            canAddTable: true,
            canSwitchBranch: true,
            canDeleteExpenditure: true,
            ownOrdersOnly: false
        },
        Manager: {
            label: 'Branch Manager (Branch Operations, Expenses & BI)',
            tabs: ['pos', 'kds', 'tables', 'sales', 'expenditures', 'coffers', 'reports', 'menu', 'staff'],
            defaultTab: 'pos',
            canSettlePayment: true,
            canApplyDiscount: true,
            canManageMenu: true,
            canAddTable: true,
            canSwitchBranch: false,
            canDeleteExpenditure: true,
            ownOrdersOnly: false
        },
        Cashier: {
            label: 'POS Cashier (Register, MoMo/Cash Billing & Expenses)',
            tabs: ['pos', 'tables', 'sales', 'expenditures', 'coffers'],
            defaultTab: 'pos',
            canSettlePayment: true,
            canApplyDiscount: true,
            canManageMenu: false,
            canAddTable: false,
            canSwitchBranch: false,
            canDeleteExpenditure: false,
            ownOrdersOnly: false
        },
        Waiter: {
            label: 'Waitress / Server (Tables, Order Taking & Own Checks)',
            tabs: ['pos', 'tables', 'kds', 'sales'],
            defaultTab: 'tables',
            canSettlePayment: false,
            canApplyDiscount: false,
            canManageMenu: false,
            canAddTable: false,
            canSwitchBranch: false,
            canDeleteExpenditure: false,
            ownOrdersOnly: true
        },
        Chef: {
            label: 'Kitchen Chef (KDS Tickets & 86/Stock Control)',
            tabs: ['kds', 'menu'],
            defaultTab: 'kds',
            canSettlePayment: false,
            canApplyDiscount: false,
            canManageMenu: false,
            canAddTable: false,
            canSwitchBranch: false,
            canDeleteExpenditure: false,
            ownOrdersOnly: false
        }
    };

    function getCurrentRoleConfig() {
        const role = state.activeStaff?.role || 'Waiter';
        return ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.Waiter;
    }

    let activeFetchCount = 0;
    const API_LOADING_LABELS = {
        bootstrap: ['Loading Restaurant Database...', 'Fetching menu, tables, branches, staff & recent orders'],
        reports_query: ['Computing Financial Reports & BI...', 'Aggregating historical sales, COGS, staff & expenditures'],
        order_items: ['Loading Order Receipt...', 'Fetching line items from database'],
        create_order: ['Processing POS Order...', 'Saving transaction & firing kitchen ticket'],
        settle_order: ['Settling Order Payment...', 'Updating transaction & table status'],
        save_expenditure: ['Saving Expenditure Voucher...', 'Recording operating expense to database'],
        save_coffer_entry: ['Saving Coffers Entry...', 'Updating treasury coffers ledger'],
        reset_demo: ['Re-seeding Historical Database...', 'Generating 2023–2026 sales & expenditure records']
    };

    function showGlobalPreloader(title = 'Fetching Database Contents...', sub = 'Please wait while records and analytics load') {
        const el = document.getElementById('globalFetchPreloader');
        const titleEl = document.getElementById('globalFetchPreloaderTitle');
        const subEl = document.getElementById('globalFetchPreloaderSub');
        if (titleEl) titleEl.textContent = title;
        if (subEl) subEl.textContent = sub;
        if (el) el.classList.remove('hidden');
    }

    function hideGlobalPreloader() {
        const el = document.getElementById('globalFetchPreloader');
        if (el) el.classList.add('hidden');
    }

    function buildTablePreloaderHtml(colspan, message = 'Loading records from database...', rows = 5) {
        let skeletonRows = '';
        for (let r = 0; r < rows; r++) {
            skeletonRows += `
                <tr class="border-b border-white/5">
                    <td colspan="${colspan}" class="py-2.5 px-4">
                        <div class="h-6 w-full literos-shimmer"></div>
                    </td>
                </tr>
            `;
        }
        return `
            <tr class="border-b border-white/10">
                <td colspan="${colspan}" class="py-4 px-4">
                    <div class="flex items-center justify-center gap-2.5 text-xs font-bold text-amber-400">
                        <i class="fa-solid fa-circle-notch fa-spin text-sm"></i>
                        <span>${escapeHtml(message)}</span>
                    </div>
                </td>
            </tr>
            ${skeletonRows}
        `;
    }

    function buildCardGridPreloaderHtml(count = 6, heightClass = 'h-36', message = 'Loading database items...') {
        let cards = '';
        for (let i = 0; i < count; i++) {
            cards += `
                <div class="glass-panel rounded-2xl p-4 border border-white/10 space-y-3">
                    <div class="flex items-center justify-between gap-2">
                        <div class="h-4 w-24 literos-shimmer"></div>
                        <div class="h-4 w-14 literos-shimmer"></div>
                    </div>
                    <div class="${heightClass} w-full literos-shimmer"></div>
                    <div class="h-4 w-3/4 literos-shimmer"></div>
                </div>
            `;
        }
        return `
            <div class="col-span-full py-2 px-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2.5 text-xs font-semibold text-amber-300">
                <i class="fa-solid fa-circle-notch fa-spin text-amber-400"></i>
                <span>${escapeHtml(message)}</span>
            </div>
            ${cards}
        `;
    }

    function setChartLoadingState(isLoading) {
        const chartIds = ['repDailyTrendChart', 'repPaymentChart', 'repOrderTypeChart', 'repCategoryChart', 'repFootTrafficHourlyChart', 'repFootTrafficDowChart'];
        chartIds.forEach(id => {
            const canvas = document.getElementById(id);
            const parent = canvas?.parentElement;
            if (!parent) return;
            parent.classList.add('relative');
            let overlay = parent.querySelector('.literos-chart-loader');
            if (isLoading) {
                if (!overlay) {
                    overlay = document.createElement('div');
                    overlay.className = 'literos-chart-loader';
                    overlay.innerHTML = `
                        <i class="fa-solid fa-circle-notch fa-spin text-amber-400 text-xl"></i>
                        <span class="text-xs font-bold text-slate-300">Loading chart analytics...</span>
                    `;
                    parent.appendChild(overlay);
                }
                overlay.classList.remove('hidden');
            } else if (overlay) {
                overlay.classList.add('hidden');
            }
        });
    }

    function renderBootstrapSkeletons() {
        const posGrid = document.getElementById('posMenuGrid');
        if (posGrid && state.menuItems.length === 0) {
            posGrid.innerHTML = buildCardGridPreloaderHtml(8, 'h-24', 'Fetching menu dishes & categories from database...');
        }
        const kdsGrid = document.getElementById('kdsGrid');
        if (kdsGrid && state.orders.length === 0) {
            kdsGrid.innerHTML = buildCardGridPreloaderHtml(4, 'h-32', 'Fetching live kitchen display tickets...');
        }
        const tablesGrid = document.getElementById('tablesGrid');
        if (tablesGrid && state.tables.length === 0) {
            tablesGrid.innerHTML = buildCardGridPreloaderHtml(6, 'h-28', 'Loading branch floor plan & table statuses...');
        }
        const salesBody = document.getElementById('salesTableBody');
        if (salesBody && state.orders.length === 0) {
            salesBody.innerHTML = buildTablePreloaderHtml(9, 'Loading recent branch sales & checks...', 6);
        }
        const expBody = document.getElementById('expendituresTableBody');
        if (expBody && state.expenditures.length === 0) {
            expBody.innerHTML = buildTablePreloaderHtml(8, 'Loading operating expenditure vouchers...', 6);
        }
        const cofBody = document.getElementById('coffersTableBody');
        if (cofBody && state.coffers.length === 0) {
            cofBody.innerHTML = buildTablePreloaderHtml(10, 'Loading finance & treasury coffers ledger...', 6);
        }
        const kpiShimmer = `<span class="inline-block h-6 w-28 literos-shimmer align-middle"></span>`;
        ['expKpiTotal', 'expKpiMomo', 'expKpiCash', 'expKpi2026',
         'cofKpiTotalRevenue', 'cofKpiManualDeposits', 'cofKpiGrossInflow',
         'cofKpiGoodsWithdrawals', 'cofKpiNormalWithdrawals', 'cofKpiNetBalance'].forEach(id => {
            const el = document.getElementById(id);
            if (el && state.branches.length === 0) el.innerHTML = kpiShimmer;
        });
    }

    function renderReportsSkeletons() {
        const kpiShimmer = `<span class="inline-block h-6 w-28 literos-shimmer align-middle"></span>`;
        const subShimmer = `<span class="inline-block h-3.5 w-36 literos-shimmer align-middle"></span>`;
        ['repKpiGrossRevenue', 'repKpiNetSales', 'repKpiGrossProfit', 'repKpiTaxService', 'repKpiTips', 'repKpiOrdersCount',
         'repFtPhysicalVisitors', 'repFtDailyAvg', 'repFtPeakWindow', 'repFtPartySpend'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = kpiShimmer;
        });
        ['repKpiPaidSplit', 'repKpiDiscounts', 'repKpiMarginPct', 'repKpiTaxBreakdown', 'repKpiGuestsCount', 'repKpiAvgCheck',
         'repFtPhysicalSub', 'repFtDailySub', 'repFtPeakSub', 'repFtPartySub'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = subShimmer;
        });

        setChartLoadingState(true);

        const ftBody = document.getElementById('repFootTrafficTableBody');
        if (ftBody) {
            ftBody.innerHTML = buildTablePreloaderHtml(8, 'Detecting branch & weekday foot traffic from POS transactions...', 5);
        }

        const itemsBody = document.getElementById('repTopItemsTableBody');
        if (itemsBody) {
            itemsBody.innerHTML = buildTablePreloaderHtml(5, 'Aggregating item-level sales & COGS profit breakdown...', 6);
        }
        const staffBody = document.getElementById('repStaffPerformanceBody');
        if (staffBody) {
            staffBody.innerHTML = buildTablePreloaderHtml(5, 'Aggregating personnel sales & commission performance...', 6);
        }
        const txBody = document.getElementById('repTransactionsTableBody');
        if (txBody) {
            txBody.innerHTML = buildTablePreloaderHtml(12, 'Fetching filtered transactions ledger from database...', 8);
        }
        const badge = document.getElementById('repTransactionsCountBadge');
        if (badge) {
            badge.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin text-amber-400 mr-1.5"></i>Loading transactions...`;
        }
    }

    async function api(action, payload = null, queryParams = '') {
        const actorId = state.activeStaff?.id || 0;
        const actorParam = actorId ? `&actor_staff_id=${actorId}` : '';
        const url = `api/index.php?action=${encodeURIComponent(action)}${actorParam}${queryParams}`;

        let bodyObj = payload;
        if (payload && typeof payload === 'object' && !payload.actor_staff_id && actorId) {
            bodyObj = { ...payload, actor_staff_id: actorId };
        }

        const options = bodyObj
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bodyObj)
            }
            : { method: 'GET' };

        const [loadTitle, loadSub] = API_LOADING_LABELS[action] || ['Syncing with Database...', 'Processing request'];
        activeFetchCount++;
        showGlobalPreloader(loadTitle, loadSub);

        try {
            const res = await fetch(url, options);
            const rawText = await res.text();
            let data;
            try {
                data = rawText ? JSON.parse(rawText) : {};
            } catch (_) {
                throw new Error(`Server returned HTTP ${res.status} (non-JSON response). Please check server PHP logs.`);
            }
            if (!res.ok || data.ok === false) {
                throw new Error(data.error || `Request failed (HTTP ${res.status})`);
            }
            return data;
        } finally {
            activeFetchCount = Math.max(0, activeFetchCount - 1);
            if (activeFetchCount === 0) {
                hideGlobalPreloader();
            }
        }
    }

    function money(val) {
        const sym = state.company?.currency_symbol || 'GHS ';
        const num = Number(val || 0);
        return `${sym}${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function renderDishVisual(item, sizeClass = 'w-11 h-11 rounded-xl', emojiClass = 'text-2xl') {
        const imgUrl = (item?.image_url || '').trim();
        if (imgUrl) {
            return `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item?.name || 'Dish')}" class="${sizeClass} object-cover border border-white/10 shrink-0">`;
        }
        const emoji = item?.image_emoji || item?.emoji || '🍽️';
        return `<span class="${emojiClass} select-none leading-none">${escapeHtml(emoji)}</span>`;
    }

    function toast(msg, type = 'success') {
        const container = document.getElementById('toastContainer');
        if (!container) return;
        const el = document.createElement('div');
        const colors = {
            success: 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200',
            warning: 'border-amber-500/40 bg-amber-950/90 text-amber-200',
            error: 'border-rose-500/40 bg-rose-950/90 text-rose-200',
            info: 'border-indigo-500/40 bg-indigo-950/90 text-indigo-200'
        };
        const icons = {
            success: 'fa-circle-check text-emerald-400',
            warning: 'fa-triangle-exclamation text-amber-400',
            error: 'fa-circle-xmark text-rose-400',
            info: 'fa-bell text-indigo-400'
        };
        el.className = `flex items-center gap-3 px-4 py-3 rounded-xl border shadow-2xl backdrop-blur-md transition-all duration-300 ${colors[type] || colors.success}`;
        el.innerHTML = `
            <i class="fa-solid ${icons[type] || icons.success} text-lg"></i>
            <span class="text-sm font-medium">${escapeHtml(msg)}</span>
        `;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateY(8px)';
            setTimeout(() => el.remove(), 280);
        }, 3400);
    }

    function getActiveBranch() {
        return state.branches.find(b => Number(b.id) === Number(state.activeBranchId)) || state.branches[0] || {};
    }

    function getEffectiveTaxRate() {
        const branch = getActiveBranch();
        if (branch && branch.tax_override !== null && branch.tax_override !== '') {
            return Number(branch.tax_override);
        }
        return Number(state.company?.tax_rate ?? 0);
    }

    function getEffectiveServiceRate() {
        if (state.orderType !== 'Dine-In') return 0;
        return Number(state.company?.service_charge_rate ?? 0);
    }

    function minutesElapsed(createdAt) {
        if (!createdAt) return 1;
        const parsed = new Date(String(createdAt).replace(' ', 'T'));
        if (isNaN(parsed.getTime())) return 5;
        const diff = Math.floor((Date.now() - parsed.getTime()) / 60000);
        return Math.max(1, diff);
    }

    // =========================================================================
    // INITIALIZATION, THEME ENGINE & BOOTSTRAP
    // =========================================================================
    async function init() {
        initTheme();
        await loadBootstrap();
        restoreAuthSession();
        setupClock();
        setupKeyboardShortcuts();
    }

    function initTheme() {
        let saved = 'light';
        try {
            saved = localStorage.getItem('literos_theme') || 'light';
        } catch (_) {}
        applyTheme(saved === 'dark' ? 'dark' : 'light', false);
    }

    function applyTheme(theme, notify = false) {
        const nextTheme = theme === 'light' ? 'light' : 'dark';
        state.theme = nextTheme;

        const root = document.documentElement;
        root.classList.remove('dark', 'light');
        root.classList.add(nextTheme);

        try {
            localStorage.setItem('literos_theme', nextTheme);
        } catch (_) {}

        // Update Top Bar & Login Screen theme toggle buttons
        const isLight = nextTheme === 'light';
        const topIcon = document.getElementById('themeToggleIcon');
        const topLabel = document.getElementById('themeToggleLabel');
        if (topIcon) {
            topIcon.className = isLight
                ? 'fa-solid fa-moon text-indigo-400'
                : 'fa-solid fa-sun text-amber-400';
        }
        if (topLabel) {
            topLabel.textContent = isLight ? 'Dark Mode' : 'Light Mode';
        }

        const loginIcon = document.getElementById('loginThemeToggleIcon');
        const loginLabel = document.getElementById('loginThemeToggleLabel');
        if (loginIcon) {
            loginIcon.className = isLight
                ? 'fa-solid fa-moon text-indigo-400'
                : 'fa-solid fa-sun text-amber-400';
        }
        if (loginLabel) {
            loginLabel.textContent = isLight ? 'Dark' : 'Light';
        }

        if (latestReportData && state.activeTab === 'reports') {
            renderReportCharts(latestReportData);
        }

        if (notify) {
            toast(`Switched to ${isLight ? 'Light' : 'Dark'} Mode theme`, 'info');
        }
    }

    function toggleTheme() {
        const next = state.theme === 'light' ? 'dark' : 'light';
        applyTheme(next, true);
    }

    function restoreAuthSession() {
        try {
            const savedId = localStorage.getItem('literos_auth_staff_id');
            if (savedId) {
                const found = state.staff.find(s => Number(s.id) === Number(savedId));
                if (found) {
                    state.activeStaff = found;
                    document.getElementById('loginScreenOverlay')?.classList.add('hidden');
                    renderAll();
                    return;
                }
            }
        } catch (_) {}
        // Show login screen if not signed in
        document.getElementById('loginScreenOverlay')?.classList.remove('hidden');
    }

    async function loadBootstrap(branchId = state.activeBranchId) {
        renderBootstrapSkeletons();
        try {
            const data = await api('bootstrap', null, `&branch_id=${branchId}`);
            state.appEnv = data.app_env || state.appEnv;
            state.isProduction = Boolean(data.is_production ?? state.isProduction);
            state.driver = data.driver || 'mysql';
            state.activeBranchId = Number(data.active_branch_id || 1);
            state.company = data.company || {};
            state.branches = data.branches || [];
            state.branchMetrics = data.branch_metrics || [];
            state.categories = data.categories || [];
            state.menuItems = data.menuItems || data.menu_items || [];
            state.staff = data.staff || [];
            state.tables = data.tables || [];
            state.orders = data.orders || [];
            state.expenditures = data.expenditures || [];
            state.expenditureSummary = data.expenditure_summary || {};
            state.coffers = data.coffers || [];
            state.coffersSummary = data.coffers_summary || {};
            state.shifts = data.shifts || [];

            if (!state.activeStaff && state.staff.length > 0) {
                const branchStaff = state.staff.find(s => Number(s.branch_id) === state.activeBranchId);
                state.activeStaff = branchStaff || state.staff[0];
            }

            renderAll();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function renderAll() {
        applyRolePermissions();
        renderTopBar();
        renderLoginCredentialsScreen();
        renderPosView();
        renderKdsView();
        renderTablesView();
        renderSalesView();
        renderExpendituresView();
        renderCoffersView();
        renderReportsFilterOptions();
        renderMenuStudioView();
        renderStaffView();
        renderBranchesView();
        renderCompanyView();
        updateBadgeCounts();
        if (state.activeTab === 'reports' && getCurrentRoleConfig().tabs.includes('reports')) {
            loadReportsData();
        }
    }

    function applyRolePermissions() {
        const cfg = getCurrentRoleConfig();

        // 1. Show/hide navigation buttons based on role's allowed tabs
        document.querySelectorAll('.nav-btn').forEach(btn => {
            const tab = btn.dataset.tab;
            const allowed = cfg.tabs.includes(tab);
            btn.classList.toggle('hidden', !allowed);
        });

        // Show/hide Management section header in sidebar
        const hasMgmtTabs = cfg.tabs.some(t => ['menu', 'staff', 'branches', 'company'].includes(t));
        const mgmtDivider = document.getElementById('navManagementDivider');
        if (mgmtDivider) {
            mgmtDivider.classList.toggle('hidden', !hasMgmtTabs);
        }

        // 2. If current activeTab is not allowed for this role, redirect to role's defaultTab
        if (!cfg.tabs.includes(state.activeTab)) {
            state.activeTab = cfg.defaultTab;
            document.querySelectorAll('.view-section').forEach(sec => {
                sec.classList.toggle('hidden', sec.id !== `view-${state.activeTab}`);
            });
            document.querySelectorAll('.nav-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
            });
        }

        // 3. Branch switcher lock for non-Admin roles (staff are locked to their assigned branch)
        const branchSelect = document.getElementById('globalBranchSelect');
        if (branchSelect) {
            branchSelect.disabled = !cfg.canSwitchBranch;
            branchSelect.title = cfg.canSwitchBranch
                ? 'Switch active branch'
                : `Branch locked to your assigned location (${state.activeStaff?.role || 'Staff'})`;
        }

        // 4. POS Quick Dish button & Pay/Settle button visibility
        const quickDishBtn = document.getElementById('btnPosQuickDish');
        if (quickDishBtn) {
            quickDishBtn.classList.toggle('hidden', !cfg.canManageMenu);
        }

        const payBtn = document.getElementById('btnPosPayAndSettle');
        const sendKitchenBtn = document.getElementById('btnPosSendToKitchen');
        if (payBtn && sendKitchenBtn) {
            if (!cfg.canSettlePayment) {
                payBtn.classList.add('hidden');
                sendKitchenBtn.classList.add('col-span-2');
            } else {
                payBtn.classList.remove('hidden');
                sendKitchenBtn.classList.remove('col-span-2');
            }
        }

        // 5. Add Floor Table button visibility
        const addTableBtn = document.getElementById('btnAddFloorTable');
        if (addTableBtn) {
            addTableBtn.classList.toggle('hidden', !cfg.canAddTable);
        }

        // 6. Menu Studio Add Dish & Category buttons visibility (Chefs can 86/restock but not create/delete dishes/categories)
        const menuAddBtn = document.getElementById('btnMenuStudioAddDish');
        if (menuAddBtn) {
            menuAddBtn.classList.toggle('hidden', !cfg.canManageMenu);
        }
        const catAddBtn = document.getElementById('btnMenuStudioAddCategory');
        if (catAddBtn) {
            catAddBtn.classList.toggle('hidden', !cfg.canManageMenu);
        }
        const catCardAddBtn = document.getElementById('btnMenuCategoryCardAdd');
        if (catCardAddBtn) {
            catCardAddBtn.classList.toggle('hidden', !cfg.canManageMenu);
        }
    }

    // =========================================================================
    // TOP BAR & NAVIGATION
    // =========================================================================
    function renderTopBar() {
        const comp = state.company;
        const branch = getActiveBranch();

        document.getElementById('brandLogoText').textContent = comp.logo_text || 'LR';
        document.getElementById('brandCompanyName').textContent = comp.name || 'Literos Hospitality';
        document.getElementById('brandTagline').textContent = comp.tagline || 'Restaurant OS';

        // Driver badge
        const dbBadge = document.getElementById('dbEngineBadge');
        if (dbBadge) {
            dbBadge.innerHTML = state.driver === 'mysql'
                ? `<span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> MySQL 8 Connected`
                : `<span class="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span> PDO Local Active`;
        }

        // Branch selector dropdown
        const branchSelect = document.getElementById('globalBranchSelect');
        if (branchSelect) {
            branchSelect.innerHTML = state.branches.map(b => `
                <option value="${b.id}" ${Number(b.id) === state.activeBranchId ? 'selected' : ''}>
                    ${escapeHtml(b.code)} — ${escapeHtml(b.name)} (${escapeHtml(b.city)})
                </option>
            `).join('');
        }

        // Active Staff Pill
        const staffPill = document.getElementById('activeStaffPill');
        if (staffPill && state.activeStaff) {
            const st = state.activeStaff;
            staffPill.innerHTML = `
                <span class="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-slate-950"
                      style="background:${escapeHtml(st.avatar_color || '#f59e0b')}">
                    ${escapeHtml(st.full_name.slice(0, 2).toUpperCase())}
                </span>
                <div class="text-left leading-tight">
                    <div class="text-xs font-semibold text-white">${escapeHtml(st.full_name)}</div>
                    <div class="text-[10px] text-amber-400 font-medium">${escapeHtml(st.role)}${state.isProduction ? '' : ` • PIN ${escapeHtml(st.pin_code)}`}</div>
                </div>
            `;
        }
    }

    function switchTab(tabName) {
        const cfg = getCurrentRoleConfig();
        if (!cfg.tabs.includes(tabName)) {
            toast(`Access Denied: ${state.activeStaff?.role || 'Your role'} cannot access that module.`, 'error');
            return;
        }
        state.activeTab = tabName;
        document.querySelectorAll('.view-section').forEach(sec => {
            sec.classList.toggle('hidden', sec.id !== `view-${tabName}`);
        });
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabName);
        });
        if (tabName === 'reports') {
            loadReportsData();
        }
    }

    async function switchBranch(branchId) {
        const cfg = getCurrentRoleConfig();
        if (!cfg.canSwitchBranch) {
            toast('Access Denied: Only Executive Admins can switch across branches.', 'error');
            renderTopBar();
            return;
        }
        state.activeBranchId = Number(branchId);
        state.selectedTableId = '';
        await loadBootstrap(state.activeBranchId);
        const branch = getActiveBranch();
        toast(`Switched terminal to ${branch.name} (${branch.city})`, 'info');
    }

    function updateBadgeCounts() {
        const activeKdsCount = state.orders.filter(o => ['Pending', 'Preparing', 'Ready'].includes(o.status)).length;
        const occupiedTables = state.tables.filter(t => t.status === 'Occupied').length;

        const kdsBadge = document.getElementById('navBadgeKds');
        if (kdsBadge) {
            kdsBadge.textContent = activeKdsCount;
            kdsBadge.classList.toggle('hidden', activeKdsCount === 0);
        }

        const tblBadge = document.getElementById('navBadgeTables');
        if (tblBadge) {
            tblBadge.textContent = `${occupiedTables}/${state.tables.length}`;
        }
    }

    // =========================================================================
    // 1. POS TERMINAL & SMART CART
    // =========================================================================
    function renderPosView() {
        // Categories Bar
        const catContainer = document.getElementById('posCategoriesBar');
        if (catContainer) {
            const allCount = state.menuItems.filter(m => Number(m.is_available) === 1).length;
            let html = `
                <button onclick="LiterosApp.setPosCategory('all')"
                        class="cat-pill px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 ${state.posCategoryId === 'all' ? 'active' : 'bg-slate-900/80 text-slate-300 hover:text-white'}">
                    <i class="fa-solid fa-border-all"></i>
                    <span>All Dishes</span>
                    <span class="px-1.5 py-0.5 text-[10px] rounded-md bg-black/25 font-mono-num">${allCount}</span>
                </button>
                <button onclick="LiterosApp.setPosCategory('popular')"
                        class="cat-pill px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 ${state.posCategoryId === 'popular' ? 'active' : 'bg-slate-900/80 text-slate-300 hover:text-white'}">
                    <i class="fa-solid fa-fire text-amber-400"></i>
                    <span>Chef Favorites</span>
                </button>
            `;
            state.categories.filter(cat => Number(cat.is_active) !== 0).forEach(cat => {
                const count = state.menuItems.filter(m => Number(m.category_id) === Number(cat.id)).length;
                const active = String(state.posCategoryId) === String(cat.id);
                html += `
                    <button onclick="LiterosApp.setPosCategory(${cat.id})"
                            class="cat-pill px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 ${active ? 'active' : 'bg-slate-900/80 text-slate-300 hover:text-white'}">
                        <i class="fa-solid ${escapeHtml(cat.icon)}"></i>
                        <span>${escapeHtml(cat.name)}</span>
                        <span class="px-1.5 py-0.5 text-[10px] rounded-md bg-black/25 font-mono-num">${count}</span>
                    </button>
                `;
            });
            catContainer.innerHTML = html;
        }

        // Menu Grid
        const grid = document.getElementById('posMenuGrid');
        if (grid) {
            const q = state.posSearch.toLowerCase().trim();
            const filtered = state.menuItems.filter(item => {
                if (state.posCategoryId === 'popular' && Number(item.is_popular) !== 1) return false;
                if (state.posCategoryId !== 'all' && state.posCategoryId !== 'popular' && Number(item.category_id) !== Number(state.posCategoryId)) {
                    return false;
                }
                if (q && !item.name.toLowerCase().includes(q) && !item.sku.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
                    return false;
                }
                return true;
            });

            if (filtered.length === 0) {
                grid.innerHTML = `
                    <div class="col-span-full py-16 text-center text-slate-400">
                        <i class="fa-solid fa-utensils text-3xl mb-3 text-slate-600"></i>
                        <p class="text-sm">No dishes match your filter. Try clearing search or adding a dish in Menu Studio.</p>
                    </div>
                `;
            } else {
                grid.innerHTML = filtered.map(item => {
                    const soldOut = Number(item.is_available) === 0 || Number(item.stock_qty) <= 0;
                    const lowStock = Number(item.stock_qty) <= Number(item.low_stock_threshold) && !soldOut;
                    const hasMods = Array.isArray(item.modifiers) && item.modifiers.length > 0;

                    return `
                        <div onclick="${soldOut ? '' : `LiterosApp.handleDishClick(${item.id})`}"
                             class="pos-card rounded-2xl p-4 flex flex-col justify-between cursor-pointer relative overflow-hidden ${soldOut ? 'opacity-45 cursor-not-allowed' : ''}">
                            <div>
                                <div class="flex items-start justify-between gap-2 mb-2.5">
                                    ${renderDishVisual(item, 'w-12 h-12 rounded-xl', 'text-3xl')}
                                    <div class="flex flex-col items-end gap-1">
                                        <span class="font-mono-num text-sm font-bold text-amber-400 bg-amber-500/10 border border-amber-500/25 px-2.5 py-0.5 rounded-lg">
                                            ${money(item.price)}
                                        </span>
                                        <span class="text-[10px] font-mono-num text-slate-400">${escapeHtml(item.sku)}</span>
                                    </div>
                                </div>
                                <h4 class="font-semibold text-sm text-white leading-snug mb-1">${escapeHtml(item.name)}</h4>
                                <p class="text-xs text-slate-400 line-clamp-2 leading-relaxed mb-3">${escapeHtml(item.description)}</p>
                            </div>
                            <div class="flex items-center justify-between pt-2.5 border-t border-white/5 text-[11px]">
                                <span class="flex items-center gap-1.5 ${lowStock ? 'text-rose-400 font-semibold' : 'text-slate-400'}">
                                    <i class="fa-solid fa-cubes-stacked text-[10px]"></i>
                                    ${soldOut ? '86\'d / Sold Out' : `${item.stock_qty} left`}
                                </span>
                                <div class="flex items-center gap-1.5">
                                    ${Number(item.is_popular) === 1 ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold">★ Popular</span>' : ''}
                                    ${hasMods ? `<button onclick="event.stopPropagation(); LiterosApp.openModifierModal(${item.id})" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] border border-white/10" title="Customize Modifiers"><i class="fa-solid fa-sliders mr-1"></i>Mods</button>` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // Table dropdown in POS Ticket
        const tableSelect = document.getElementById('posTableSelect');
        if (tableSelect) {
            tableSelect.innerHTML = `<option value="">-- Counter / Walk-in --</option>` +
                state.tables.map(t => `
                    <option value="${t.id}" ${String(t.id) === String(state.selectedTableId) ? 'selected' : ''}>
                        ${escapeHtml(t.table_number)} (${escapeHtml(t.zone)} • ${t.capacity}p) [${escapeHtml(t.status)}]
                    </option>
                `).join('');
        }

        renderCartTicket();
    }

    function setPosCategory(catId) {
        state.posCategoryId = catId;
        renderPosView();
    }

    function setPosSearch(val) {
        state.posSearch = val;
        renderPosView();
    }

    function handleDishClick(menuId) {
        const item = state.menuItems.find(m => Number(m.id) === Number(menuId));
        if (!item) return;
        addToCart(item, '', 0);
    }

    function openModifierModal(menuId) {
        const item = state.menuItems.find(m => Number(m.id) === Number(menuId));
        if (!item) return;
        state.pendingMenuItem = item;
        state.selectedModifiers = [];

        const titleEl = document.getElementById('modModalDishTitle');
        titleEl.innerHTML = `<span class="inline-flex items-center gap-2">${renderDishVisual(item, 'w-7 h-7 rounded-lg', 'text-lg')}<span>${escapeHtml(item.name)}</span></span>`;
        document.getElementById('modModalDishPrice').textContent = money(item.price);
        document.getElementById('modCustomNote').value = '';

        const list = document.getElementById('modOptionsList');
        const mods = Array.isArray(item.modifiers) ? item.modifiers : [];
        list.innerHTML = mods.map((m, idx) => `
            <label class="flex items-center justify-between p-3 rounded-xl bg-slate-900/90 border border-white/10 cursor-pointer hover:border-amber-500/40">
                <div class="flex items-center gap-2.5">
                    <input type="checkbox" value="${escapeHtml(m)}" onchange="LiterosApp.toggleModifierOption(this.value)"
                           class="w-4 h-4 accent-amber-500 rounded">
                    <span class="text-sm text-slate-200">${escapeHtml(m)}</span>
                </div>
            </label>
        `).join('');

        document.getElementById('modifierModal').classList.remove('hidden');
    }

    function toggleModifierOption(modStr) {
        const idx = state.selectedModifiers.indexOf(modStr);
        if (idx >= 0) {
            state.selectedModifiers.splice(idx, 1);
        } else {
            state.selectedModifiers.push(modStr);
        }
    }

    function confirmModifierModal() {
        if (!state.pendingMenuItem) return;
        const customNote = document.getElementById('modCustomNote').value.trim();
        const allMods = [...state.selectedModifiers];
        if (customNote) allMods.push(customNote);

        // Parse any (+$X) or (+GHS X) or (+¢X) upcharge inside selected modifiers
        let extraPrice = 0;
        allMods.forEach(m => {
            const match = m.match(/\+(?:\$|GHS\s*|¢\s*)(\d+(?:\.\d+)?)/i);
            if (match) extraPrice += parseFloat(match[1]);
        });

        addToCart(state.pendingMenuItem, allMods.join(', '), extraPrice);
        closeModal('modifierModal');
    }

    function addToCart(item, modifiers = '', extraPrice = 0) {
        const key = `${item.id}::${modifiers}`;
        const existing = state.cart.find(c => c.key === key);
        if (existing) {
            existing.quantity += 1;
        } else {
            state.cart.push({
                key,
                menu_item_id: Number(item.id),
                name: item.name,
                emoji: item.image_emoji || '🍽️',
                image_url: item.image_url || '',
                unit_price: Number(item.price) + extraPrice,
                extra_price: extraPrice,
                quantity: 1,
                modifiers
            });
        }
        renderCartTicket();
    }

    function updateCartQty(key, delta) {
        const idx = state.cart.findIndex(c => c.key === key);
        if (idx === -1) return;
        state.cart[idx].quantity += delta;
        if (state.cart[idx].quantity <= 0) {
            state.cart.splice(idx, 1);
        }
        renderCartTicket();
    }

    function clearCart() {
        state.cart = [];
        state.discountPercent = 0;
        state.tipAmount = 0;
        state.orderNotes = '';
        renderCartTicket();
    }

    function setOrderType(type) {
        state.orderType = type;
        document.querySelectorAll('.order-type-btn').forEach(btn => {
            const active = btn.dataset.type === type;
            btn.className = `order-type-btn flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                active
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                    : 'bg-slate-900/70 text-slate-400 hover:text-white'
            }`;
        });
        renderCartTicket();
    }

    function setDiscountPercent(pct) {
        state.discountPercent = Number(pct);
        renderCartTicket();
    }

    function setQuickTip(amount) {
        state.tipAmount = Number(amount);
        renderCartTicket();
    }

    function getCartTotals() {
        const subtotal = state.cart.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
        const discountAmount = +(subtotal * (state.discountPercent / 100)).toFixed(2);
        const taxable = Math.max(0, subtotal - discountAmount);
        const taxRate = getEffectiveTaxRate();
        const serviceRate = getEffectiveServiceRate();
        const taxAmount = +(taxable * (taxRate / 100)).toFixed(2);
        const serviceCharge = +(taxable * (serviceRate / 100)).toFixed(2);
        const total = +(taxable + taxAmount + serviceCharge + state.tipAmount).toFixed(2);

        return { subtotal, discountAmount, taxRate, taxAmount, serviceRate, serviceCharge, tipAmount: state.tipAmount, total };
    }

    function renderCartTicket() {
        const listEl = document.getElementById('posCartItemsList');
        const countEl = document.getElementById('posCartCountBadge');
        const totalItems = state.cart.reduce((acc, i) => acc + i.quantity, 0);
        if (countEl) countEl.textContent = `${totalItems} item${totalItems === 1 ? '' : 's'}`;

        if (listEl) {
            if (state.cart.length === 0) {
                listEl.innerHTML = `
                    <div class="py-12 text-center text-slate-500">
                        <div class="w-12 h-12 rounded-2xl bg-slate-900/80 border border-white/5 flex items-center justify-center mx-auto mb-3">
                            <i class="fa-solid fa-receipt text-slate-600 text-lg"></i>
                        </div>
                        <p class="text-xs font-medium text-slate-400">Ticket is empty</p>
                        <p class="text-[11px] text-slate-500 mt-1">Tap any dish card on the left to build an order</p>
                    </div>
                `;
            } else {
                listEl.innerHTML = state.cart.map(item => `
                    <div class="p-3 rounded-xl bg-slate-900/85 border border-white/5 flex items-start justify-between gap-2">
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                                ${renderDishVisual(item, 'w-6 h-6 rounded-md', 'text-base')}
                                <span class="text-xs font-semibold text-white truncate">${escapeHtml(item.name)}</span>
                            </div>
                            ${item.modifiers ? `<div class="text-[11px] text-amber-400/90 mt-0.5">↳ ${escapeHtml(item.modifiers)}</div>` : ''}
                            <div class="text-[11px] text-slate-400 font-mono-num mt-1">${money(item.unit_price)} each</div>
                        </div>
                        <div class="flex flex-col items-end gap-1.5">
                            <div class="flex items-center gap-1 bg-slate-950 rounded-lg p-0.5 border border-white/10">
                                <button onclick="LiterosApp.updateCartQty('${escapeHtml(item.key)}', -1)"
                                        class="w-6 h-6 rounded-md hover:bg-slate-800 text-slate-300 text-xs flex items-center justify-center">
                                    <i class="fa-solid fa-minus text-[10px]"></i>
                                </button>
                                <span class="w-6 text-center font-mono-num text-xs font-bold text-white">${item.quantity}</span>
                                <button onclick="LiterosApp.updateCartQty('${escapeHtml(item.key)}', 1)"
                                        class="w-6 h-6 rounded-md hover:bg-amber-500 hover:text-slate-950 text-slate-300 text-xs flex items-center justify-center">
                                    <i class="fa-solid fa-plus text-[10px]"></i>
                                </button>
                            </div>
                            <span class="font-mono-num text-xs font-bold text-emerald-400">${money(item.unit_price * item.quantity)}</span>
                        </div>
                    </div>
                `).join('');
            }
        }

        const totals = getCartTotals();
        document.getElementById('cartSubtotal').textContent = money(totals.subtotal);
        document.getElementById('cartDiscount').textContent = `-${money(totals.discountAmount)}`;
        document.getElementById('cartTaxLabel').textContent = `Tax (${totals.taxRate}%)`;
        document.getElementById('cartTax').textContent = money(totals.taxAmount);
        document.getElementById('cartServiceLabel').textContent = `Service (${totals.serviceRate}%)`;
        document.getElementById('cartService').textContent = money(totals.serviceCharge);
        document.getElementById('cartTip').textContent = money(totals.tipAmount);
        document.getElementById('cartGrandTotal').textContent = money(totals.total);
    }

    function openCheckoutModal() {
        if (state.cart.length === 0) {
            toast('Add at least one dish to the ticket before firing order', 'warning');
            return;
        }
        const totals = getCartTotals();
        document.getElementById('checkoutModalTotal').textContent = money(totals.total);
        document.getElementById('checkoutTenderedInput').value = totals.total.toFixed(2);
        document.getElementById('checkoutChangeDue').textContent = money(0);
        document.getElementById('checkoutSplitPerPerson').textContent = money(totals.total / Math.max(1, state.guestsCount));
        document.getElementById('checkoutModal').classList.remove('hidden');
    }

    function updateTenderedCalculation() {
        const totals = getCartTotals();
        const tendered = parseFloat(document.getElementById('checkoutTenderedInput').value || 0);
        const change = Math.max(0, tendered - totals.total);
        document.getElementById('checkoutChangeDue').textContent = money(change);
    }

    function selectPaymentMethod(method) {
        state.paymentMethod = method;
        document.querySelectorAll('.pay-method-btn').forEach(btn => {
            const active = btn.dataset.method === method;
            btn.className = `pay-method-btn p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 transition-all ${
                active
                    ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                    : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
            }`;
        });
    }

    async function submitOrder(paymentStatus = 'Paid') {
        if (state.cart.length === 0) {
            toast('Please add items to the ticket first', 'warning');
            return;
        }

        const totals = getCartTotals();
        const tableSelect = document.getElementById('posTableSelect');
        const customerInput = document.getElementById('posCustomerName');
        const notesInput = document.getElementById('posOrderNotes');

        const payload = {
            branch_id: state.activeBranchId,
            table_id: tableSelect?.value ? Number(tableSelect.value) : null,
            staff_id: state.activeStaff?.id || 1,
            customer_name: customerInput?.value || 'Walk-in Guest',
            guests_count: state.guestsCount,
            order_type: state.orderType,
            payment_status: paymentStatus,
            payment_method: state.paymentMethod,
            discount_amount: totals.discountAmount,
            tip_amount: totals.tipAmount,
            amount_tendered: parseFloat(document.getElementById('checkoutTenderedInput')?.value || totals.total),
            notes: notesInput?.value || '',
            items: state.cart.map(c => ({
                menu_item_id: c.menu_item_id,
                quantity: c.quantity,
                modifiers: c.modifiers,
                extra_price: c.extra_price
            }))
        };

        try {
            const res = await api('create_order', payload);
            closeModal('checkoutModal');
            clearCart();
            if (notesInput) notesInput.value = '';
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'success');

            // Open thermal receipt preview for the newly created order
            if (res.order_id) {
                viewReceipt(res.order_id);
            }
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 2. KITCHEN DISPLAY SYSTEM (KDS)
    // =========================================================================
    function renderKdsView() {
        const container = document.getElementById('kdsTicketsGrid');
        if (!container) return;

        const activeTickets = state.orders.filter(o => ['Pending', 'Preparing', 'Ready'].includes(o.status));

        document.getElementById('kdsStatCooking').textContent = activeTickets.filter(o => o.status === 'Preparing' || o.status === 'Pending').length;
        document.getElementById('kdsStatReady').textContent = activeTickets.filter(o => o.status === 'Ready').length;

        if (activeTickets.length === 0) {
            container.innerHTML = `
                <div class="col-span-full py-20 text-center glass-panel rounded-2xl">
                    <i class="fa-solid fa-kitchen-set text-4xl text-emerald-400 mb-3"></i>
                    <h3 class="text-lg font-bold text-white">All Kitchen Tickets Cleared!</h3>
                    <p class="text-xs text-slate-400 mt-1">New orders fired from the POS Terminal will appear here instantaneously.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = activeTickets.map(ord => {
            const mins = minutesElapsed(ord.created_at);
            const isUrgent = mins >= 20 && ord.status !== 'Ready';
            const statusColors = {
                Pending: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                Preparing: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
                Ready: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            };

            return `
                <div class="glass-panel rounded-2xl p-5 flex flex-col justify-between border-2 ${isUrgent ? 'kds-urgent border-rose-500/60' : 'border-white/10'}">
                    <div>
                        <div class="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
                            <div>
                                <div class="flex items-center gap-2">
                                    <span class="font-mono-num text-base font-extrabold text-white">${escapeHtml(ord.order_number)}</span>
                                    <span class="px-2 py-0.5 rounded-md text-[11px] font-bold border ${statusColors[ord.status] || ''}">
                                        ${escapeHtml(ord.status.toUpperCase())}
                                    </span>
                                </div>
                                <p class="text-xs text-slate-300 font-semibold mt-1">
                                    ${ord.table_number ? `<i class="fa-solid fa-chair text-amber-400 mr-1"></i>Table ${escapeHtml(ord.table_number)}` : escapeHtml(ord.order_type)}
                                    • ${escapeHtml(ord.customer_name)}
                                </p>
                            </div>
                            <div class="text-right">
                                <span class="px-2.5 py-1 rounded-lg font-mono-num text-xs font-bold ${isUrgent ? 'bg-rose-500 text-white' : 'bg-slate-800 text-amber-300'}">
                                    <i class="fa-regular fa-clock mr-1"></i>${mins}m
                                </span>
                                <div class="text-[10px] text-slate-400 mt-1">Server: ${escapeHtml(ord.staff_name || 'Staff')}</div>
                            </div>
                        </div>

                        ${ord.notes ? `
                            <div class="mt-3 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                                <i class="fa-solid fa-circle-exclamation text-amber-400 mt-0.5"></i>
                                <span>${escapeHtml(ord.notes)}</span>
                            </div>
                        ` : ''}

                        <ul class="mt-3 space-y-2">
                            ${(ord.items || []).map(item => `
                                <li class="flex items-start justify-between gap-2 py-1.5 border-b border-white/5 last:border-none">
                                    <div>
                                        <span class="inline-flex items-center justify-center w-6 h-6 rounded-md bg-amber-500/20 text-amber-300 font-mono-num text-xs font-bold mr-2">
                                            ${item.quantity}x
                                        </span>
                                        <span class="text-sm font-semibold text-white">${escapeHtml(item.item_name)}</span>
                                        ${item.modifiers ? `<div class="text-xs text-rose-300 ml-8 mt-0.5">★ ${escapeHtml(item.modifiers)}</div>` : ''}
                                    </div>
                                    <span class="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">${escapeHtml(item.kitchen_status)}</span>
                                </li>
                            `).join('')}
                        </ul>
                    </div>

                    <div class="grid grid-cols-2 gap-2 pt-4 mt-4 border-t border-white/10">
                        ${ord.status !== 'Ready' ? `
                            <button onclick="LiterosApp.updateOrderStatus(${ord.id}, 'Ready')"
                                    class="col-span-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition">
                                <i class="fa-solid fa-bell-concierge"></i>
                                Mark Order Ready to Serve
                            </button>
                        ` : `
                            <button onclick="LiterosApp.updateOrderStatus(${ord.id}, 'Completed')"
                                    class="col-span-2 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition">
                                <i class="fa-solid fa-check-double"></i>
                                Bump & Complete Ticket
                            </button>
                        `}
                    </div>
                </div>
            `;
        }).join('');
    }

    async function updateOrderStatus(orderId, status) {
        try {
            const res = await api('update_order_status', { order_id: orderId, status });
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'success');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 3. INTERACTIVE FLOOR PLAN & TABLES
    // =========================================================================
    function renderTablesView() {
        const grid = document.getElementById('floorTablesGrid');
        if (!grid) return;
        const cfg = getCurrentRoleConfig();

        const filtered = state.tables.filter(t => state.floorZone === 'all' || t.zone === state.floorZone);

        const counts = {
            Available: state.tables.filter(t => t.status === 'Available').length,
            Occupied: state.tables.filter(t => t.status === 'Occupied').length,
            Reserved: state.tables.filter(t => t.status === 'Reserved').length,
            Cleaning: state.tables.filter(t => t.status === 'Needs Cleaning').length
        };
        document.getElementById('floorCountAvailable').textContent = counts.Available;
        document.getElementById('floorCountOccupied').textContent = counts.Occupied;
        document.getElementById('floorCountReserved').textContent = counts.Reserved;
        document.getElementById('floorCountCleaning').textContent = counts.Cleaning;

        grid.innerHTML = filtered.map(t => {
            const styles = {
                'Available': 'border-emerald-500/40 bg-emerald-950/20 hover:border-emerald-400',
                'Occupied': 'border-rose-500/50 bg-rose-950/25 hover:border-rose-400',
                'Reserved': 'border-amber-500/50 bg-amber-950/25 hover:border-amber-400',
                'Needs Cleaning': 'border-indigo-500/40 bg-indigo-950/25 hover:border-indigo-400'
            };
            const dotColors = {
                'Available': 'bg-emerald-400',
                'Occupied': 'bg-rose-500 animate-pulse',
                'Reserved': 'bg-amber-400',
                'Needs Cleaning': 'bg-indigo-400'
            };

            return `
                <div class="table-node rounded-2xl p-5 border-2 flex flex-col justify-between ${styles[t.status] || styles.Available}">
                    <div>
                        <div class="flex items-center justify-between mb-3">
                            <span class="px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/10 font-mono-num text-sm font-extrabold text-white">
                                ${escapeHtml(t.table_number)}
                            </span>
                            <span class="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                                <span class="w-2 h-2 rounded-full ${dotColors[t.status] || 'bg-emerald-400'}"></span>
                                ${escapeHtml(t.status)}
                            </span>
                        </div>
                        <div class="text-xs text-slate-400 flex items-center gap-3 mb-3">
                            <span><i class="fa-solid fa-location-dot mr-1 text-slate-500"></i>${escapeHtml(t.zone)}</span>
                            <span><i class="fa-solid fa-users mr-1 text-slate-500"></i>Cap: ${t.capacity}p</span>
                        </div>

                        ${t.active_order ? `
                            <div class="p-3 rounded-xl bg-slate-950/85 border border-white/10 mb-3">
                                <div class="flex items-center justify-between text-xs">
                                    <span class="font-mono-num font-bold text-amber-400">${escapeHtml(t.active_order.order_number)}</span>
                                    <span class="font-mono-num font-bold text-emerald-400">${money(t.active_order.total_amount)}</span>
                                </div>
                                <div class="text-[11px] text-slate-400 mt-1 truncate">${escapeHtml(t.active_order.customer_name)}</div>
                            </div>
                        ` : `
                            <div class="p-3 rounded-xl bg-slate-950/40 border border-white/5 mb-3 text-[11px] text-slate-500">
                                Ready for seating (${t.capacity} seats)
                            </div>
                        `}
                    </div>

                    <div class="flex items-center gap-1.5 pt-2 border-t border-white/10">
                        <button onclick="LiterosApp.openPosForTable(${t.id}, '${escapeHtml(t.table_number)}', ${t.capacity})"
                                class="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition">
                            <i class="fa-solid fa-cash-register mr-1"></i>Order
                        </button>
                        <select onchange="LiterosApp.changeTableStatus(${t.id}, this.value, ${t.capacity})"
                                class="bg-slate-900 border border-white/15 rounded-xl px-2 py-2 text-xs text-slate-200 outline-none">
                            <option value="Available" ${t.status === 'Available' ? 'selected' : ''}>Available</option>
                            <option value="Occupied" ${t.status === 'Occupied' ? 'selected' : ''}>Occupied</option>
                            <option value="Reserved" ${t.status === 'Reserved' ? 'selected' : ''}>Reserved</option>
                            <option value="Needs Cleaning" ${t.status === 'Needs Cleaning' ? 'selected' : ''}>Cleaning</option>
                        </select>
                        ${cfg.canAddTable ? `
                            <button type="button" onclick="LiterosApp.editTable(${t.id})"
                                    title="Edit Table"
                                    class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs text-slate-200 transition">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    function setFloorZone(zone) {
        state.floorZone = zone;
        document.querySelectorAll('.floor-zone-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.zone === zone);
        });
        renderTablesView();
    }

    function openPosForTable(tableId, tableNum, cap) {
        state.selectedTableId = tableId;
        state.orderType = 'Dine-In';
        state.guestsCount = cap;
        const custInput = document.getElementById('posCustomerName');
        if (custInput) custInput.value = `Table ${tableNum} Guests`;
        switchTab('pos');
        renderPosView();
        toast(`Selected Table ${tableNum} in POS Terminal`, 'info');
    }

    async function changeTableStatus(tableId, status, cap) {
        try {
            await api('update_table_status', {
                table_id: tableId,
                status,
                current_guests: status === 'Occupied' ? cap : 0,
                assigned_staff_id: state.activeStaff?.id || null
            });
            await loadBootstrap(state.activeBranchId);
            toast(`Table status updated to ${status}`);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function openNewTableModal() {
        const form = document.getElementById('tableForm');
        if (!form) return;
        form.reset();
        form.id.value = '';
        form.capacity.value = 4;
        const titleEl = document.getElementById('tableModalTitle');
        const btnEl = document.getElementById('tableModalSubmitBtn');
        if (titleEl) titleEl.textContent = 'Add Floor Table';
        if (btnEl) btnEl.textContent = 'Add Table';
        openModal('tableModal');
    }

    function editTable(id) {
        const t = (state.tables || []).find(item => Number(item.id) === Number(id));
        if (!t) return;
        const form = document.getElementById('tableForm');
        if (!form) return;
        form.id.value = t.id;
        form.table_number.value = t.table_number || '';
        form.zone.value = t.zone || 'Main Hall';
        form.capacity.value = t.capacity || 4;
        const titleEl = document.getElementById('tableModalTitle');
        const btnEl = document.getElementById('tableModalSubmitBtn');
        if (titleEl) titleEl.textContent = `Edit Table: ${t.table_number}`;
        if (btnEl) btnEl.textContent = 'Save Changes';
        openModal('tableModal');
    }

    async function submitNewTable(e) {
        e.preventDefault();
        const form = e.target;
        const tableId = form.id?.value ? Number(form.id.value) : 0;
        const existing = tableId > 0 ? (state.tables || []).find(t => Number(t.id) === tableId) : null;
        const payload = {
            id: tableId,
            branch_id: existing ? Number(existing.branch_id || state.activeBranchId) : state.activeBranchId,
            table_number: form.table_number.value,
            zone: form.zone.value,
            capacity: Number(form.capacity.value)
        };
        try {
            const res = await api('save_table', payload);
            form.reset();
            if (form.id) form.id.value = '';
            closeModal('tableModal');
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 4. SALES LEDGER, ANALYTICS & THERMAL RECEIPTS
    // =========================================================================
    function renderSalesView() {
        const cfg = getCurrentRoleConfig();
        const myId = Number(state.activeStaff?.id || 0);

        // Waiters only see their own orders & tips; Cashiers/Managers/Admins see branch orders
        const scopedOrders = cfg.ownOrdersOnly
            ? state.orders.filter(o => Number(o.staff_id) === myId)
            : state.orders;

        const validOrders = scopedOrders.filter(o => o.status !== 'Cancelled');
        const grossRev = validOrders.reduce((s, o) => s + Number(o.total_amount), 0);
        const totalTax = validOrders.reduce((s, o) => s + Number(o.tax_amount), 0);
        const totalTips = validOrders.reduce((s, o) => s + Number(o.tip_amount), 0);
        const avgTicket = validOrders.length > 0 ? grossRev / validOrders.length : 0;

        document.getElementById('metricGrossRevenue').textContent = money(grossRev);
        document.getElementById('metricAvgTicket').textContent = money(avgTicket);
        document.getElementById('metricTotalOrders').textContent = validOrders.length;
        document.getElementById('metricTotalTips').textContent = `${money(totalTips)} tips • ${money(totalTax)} tax`;

        // Payment Method Breakdown Bars
        const breakdownEl = document.getElementById('paymentMethodBreakdown');
        if (breakdownEl) {
            const methods = ['Cash', 'MoMo', 'QR Pay', 'Card', 'Split'];
            breakdownEl.innerHTML = methods.map(m => {
                const sum = validOrders.filter(o => o.payment_method === m).reduce((acc, o) => acc + Number(o.total_amount), 0);
                const pct = grossRev > 0 ? Math.round((sum / grossRev) * 100) : 0;
                const barColor = m === 'MoMo' ? 'bg-yellow-400' : (m === 'Cash' ? 'bg-emerald-400' : 'bg-amber-500');
                return `
                    <div>
                        <div class="flex justify-between text-xs mb-1">
                            <span class="font-medium text-slate-300">${m === 'MoMo' ? 'MoMo (Mobile Money)' : m}</span>
                            <span class="font-mono-num text-slate-400">${money(sum)} (${pct}%)</span>
                        </div>
                        <div class="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                            <div class="h-full ${barColor} rounded-full" style="width:${pct}%"></div>
                        </div>
                    </div>
                `;
            }).join('');
        }

        // Orders Table
        const tbody = document.getElementById('salesTableBody');
        if (!tbody) return;

        const q = state.salesSearch.toLowerCase().trim();
        const filtered = scopedOrders.filter(o => {
            if (state.salesStatusFilter !== 'all' && o.status !== state.salesStatusFilter) return false;
            if (q && !o.order_number.toLowerCase().includes(q) && !o.customer_name.toLowerCase().includes(q) && !(o.staff_name || '').toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });

        tbody.innerHTML = filtered.map(o => {
            const statusBadges = {
                Preparing: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                Ready: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
                Completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                Cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30'
            };
            const payBadge = o.payment_status === 'Paid'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/20 text-rose-300 border-rose-500/40';

            return `
                <tr class="border-b border-white/5 hover:bg-white/[0.02] transition">
                    <td class="py-3.5 px-4 font-mono-num text-xs font-bold text-amber-400">${escapeHtml(o.order_number)}</td>
                    <td class="py-3.5 px-4">
                        <div class="text-xs font-semibold text-white">${escapeHtml(o.customer_name)}</div>
                        <div class="text-[11px] text-slate-400">${escapeHtml(o.order_type)} ${o.table_number ? `• Table ${escapeHtml(o.table_number)}` : ''}</div>
                    </td>
                    <td class="py-3.5 px-4 text-xs text-slate-300">${escapeHtml(o.staff_name || 'Staff')}</td>
                    <td class="py-3.5 px-4">
                        <span class="px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadges[o.status] || 'bg-slate-800 text-slate-300'}">
                            ${escapeHtml(o.status)}
                        </span>
                    </td>
                    <td class="py-3.5 px-4">
                        <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold border ${payBadge}">
                            ${escapeHtml(o.payment_status)} (${escapeHtml(o.payment_method)})
                        </span>
                    </td>
                    <td class="py-3.5 px-4 font-mono-num text-xs font-bold text-white text-right">${money(o.total_amount)}</td>
                    <td class="py-3.5 px-4 text-right">
                        <div class="inline-flex items-center gap-1.5">
                            <button onclick="LiterosApp.viewReceipt(${o.id})"
                                    class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-white/10"
                                    title="Print / View Thermal Receipt">
                                <i class="fa-solid fa-print mr-1"></i>Receipt
                            </button>
                            ${(o.payment_status === 'Unpaid' && cfg.canSettlePayment) ? `
                                <button onclick="LiterosApp.quickSettleOrder(${o.id})"
                                        class="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs">
                                    Pay
                                </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    async function quickSettleOrder(orderId) {
        try {
            const res = await api('settle_order_payment', { order_id: orderId, payment_method: 'MoMo', tip_amount: 20 });
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'success');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 4A-EXP. OPERATING EXPENDITURES MODULE
    // =========================================================================
    function renderExpendituresView() {
        const cfg = getCurrentRoleConfig();
        const branchSel = document.getElementById('expFormBranchSelect');
        if (branchSel) {
            branchSel.innerHTML = state.branches.map(b =>
                `<option value="${b.id}" ${Number(b.id) === Number(state.activeBranchId) ? 'selected' : ''}>${escapeHtml(b.code)} — ${escapeHtml(b.name)}</option>`
            ).join('');
            branchSel.disabled = !cfg.canSwitchBranch;
        }

        const sum = state.expenditureSummary || {};
        const elTot = document.getElementById('expMetricTotalAmount');
        const elCnt = document.getElementById('expMetricTotalCount');
        const elYtd = document.getElementById('expMetricYtdAmount');
        const elMomo = document.getElementById('expMetricMomoAmount');
        const elCash = document.getElementById('expMetricCashAmount');

        if (elTot) elTot.textContent = money(sum.total_amount || 0);
        if (elCnt) elCnt.textContent = `${sum.total_count || 0} recorded expenditure vouchers`;
        if (elYtd) elYtd.textContent = money(sum.ytd_2026_amount || 0);
        if (elMomo) elMomo.textContent = money(sum.momo_amount || 0);
        if (elCash) elCash.textContent = money(sum.cash_amount || 0);

        const tbody = document.getElementById('expendituresTableBody');
        if (!tbody) return;

        const q = (state.expSearch || '').toLowerCase().trim();
        const filtered = (state.expenditures || []).filter(e => {
            if (state.expCategoryFilter !== 'all' && e.category !== state.expCategoryFilter) return false;
            if (state.expMethodFilter !== 'all' && e.payment_method !== state.expMethodFilter) return false;
            if (q && !(e.reference_no || '').toLowerCase().includes(q)
                && !(e.title || '').toLowerCase().includes(q)
                && !(e.vendor_name || '').toLowerCase().includes(q)
                && !(e.category || '').toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="py-12 text-center text-xs text-slate-500">No expenditure vouchers match your filter criteria.</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered.map(e => {
            const methodBadge = e.payment_method === 'MoMo'
                ? 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30'
                : (e.payment_method === 'Cash'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30');

            return `
                <tr class="border-b border-white/5 hover:bg-white/[0.02] transition">
                    <td class="py-3.5 px-4 font-mono-num text-xs font-bold text-rose-400">${escapeHtml(e.reference_no)}</td>
                    <td class="py-3.5 px-4 font-mono-num text-xs text-slate-300">${escapeHtml(e.expense_date)}</td>
                    <td class="py-3.5 px-4 text-xs text-slate-300">${escapeHtml(e.branch_code || e.branch_name || '')}</td>
                    <td class="py-3.5 px-4">
                        <span class="px-2.5 py-0.5 rounded-md bg-slate-900 border border-white/10 text-[11px] font-semibold text-amber-300">
                            ${escapeHtml(e.category)}
                        </span>
                    </td>
                    <td class="py-3.5 px-4">
                        <div class="text-xs font-semibold text-white">${escapeHtml(e.title)}</div>
                        <div class="text-[11px] text-slate-400">${escapeHtml(e.vendor_name || (e.category === 'Other' ? 'Miscellaneous / Other' : 'Direct Vendor'))} ${e.notes ? `• ${escapeHtml(e.notes)}` : ''}</div>
                    </td>
                    <td class="py-3.5 px-4 text-xs text-slate-300">${escapeHtml(e.staff_name || 'Manager')}</td>
                    <td class="py-3.5 px-4">
                        <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold border ${methodBadge}">
                            ${escapeHtml(e.payment_method)}
                        </span>
                    </td>
                    <td class="py-3.5 px-4 font-mono-num text-xs font-extrabold text-rose-400 text-right">-${money(e.amount)}</td>
                    <td class="py-3.5 px-4 text-right">
                        <div class="inline-flex items-center gap-1.5">
                            <button onclick="LiterosApp.editExpenditure(${e.id})"
                                    class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            ${cfg.canDeleteExpenditure ? `
                                <button onclick="LiterosApp.deleteExpenditure(${e.id})"
                                        class="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-600 text-xs text-rose-300 hover:text-white">
                                    <i class="fa-solid fa-trash"></i>
                                </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    }

    function handleExpenditureCategoryChange(category) {
        const row = document.getElementById('expVendorApprovalRow');
        if (!row) return;
        row.classList.toggle('hidden', category === 'Other');
    }

    function openNewExpenditureModal() {
        const form = document.getElementById('expenditureForm');
        if (!form) return;
        form.reset();
        form.id.value = '';
        form.branch_id.value = state.activeBranchId;
        form.expense_date.value = new Date().toISOString().slice(0, 10);
        form.payment_method.value = 'MoMo';
        handleExpenditureCategoryChange(form.category.value);
        document.getElementById('expenditureModalTitle').innerHTML = `<i class="fa-solid fa-wallet text-rose-400 mr-1.5"></i>Record Branch Expenditure`;
        document.getElementById('expenditureModal').classList.remove('hidden');
    }

    function editExpenditure(id) {
        const exp = (state.expenditures || []).find(e => Number(e.id) === Number(id));
        if (!exp) return;
        const form = document.getElementById('expenditureForm');
        if (!form) return;
        form.id.value = exp.id;
        form.branch_id.value = exp.branch_id;
        form.category.value = exp.category;
        form.title.value = exp.title;
        form.amount.value = exp.amount;
        form.payment_method.value = exp.payment_method || 'MoMo';
        form.expense_date.value = exp.expense_date;
        form.vendor_name.value = exp.vendor_name || '';
        form.notes.value = exp.notes || '';
        handleExpenditureCategoryChange(form.category.value);
        document.getElementById('expenditureModalTitle').innerHTML = `<i class="fa-solid fa-pen text-amber-400 mr-1.5"></i>Edit Expenditure: ${escapeHtml(exp.reference_no)}`;
        document.getElementById('expenditureModal').classList.remove('hidden');
    }

    async function submitExpenditureForm(e) {
        e.preventDefault();
        const form = e.target;
        const isOther = form.category.value === 'Other';
        const payload = {
            id: form.id.value ? Number(form.id.value) : 0,
            branch_id: Number(form.branch_id.value || state.activeBranchId),
            category: form.category.value,
            title: form.title.value,
            amount: parseFloat(form.amount.value),
            payment_method: form.payment_method.value,
            expense_date: form.expense_date.value,
            vendor_name: isOther ? '' : form.vendor_name.value,
            notes: isOther ? '' : form.notes.value
        };
        try {
            const res = await api('save_expenditure', payload);
            closeModal('expenditureModal');
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'success');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function deleteExpenditure(id) {
        try {
            const res = await api('delete_expenditure', { id });
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'info');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function exportExpendituresCsv() {
        const headers = ['Voucher Ref', 'Expense Date', 'Branch', 'Category', 'Title', 'Vendor', 'Payment Method', 'Amount', 'Approved By', 'Notes'];
        const rows = (state.expenditures || []).map(e => [
            e.reference_no,
            e.expense_date,
            `"${(e.branch_name || '').replace(/"/g, '""')}"`,
            `"${(e.category || '').replace(/"/g, '""')}"`,
            `"${(e.title || '').replace(/"/g, '""')}"`,
            `"${(e.vendor_name || '').replace(/"/g, '""')}"`,
            e.payment_method,
            e.amount,
            `"${(e.staff_name || '').replace(/"/g, '""')}"`,
            `"${(e.notes || '').replace(/"/g, '""')}"`
        ]);
        const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `shakes_and_dessert_expenditures_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        toast('Expenditures ledger exported to CSV');
    }

    async function viewReceipt(orderId) {
        let ord = state.orders.find(o => Number(o.id) === Number(orderId));
        if (!ord && latestReportData && Array.isArray(latestReportData.transactions)) {
            ord = latestReportData.transactions.find(o => Number(o.id) === Number(orderId));
        }
        if (!ord) return;
        const comp = state.company;
        const branch = state.branches.find(b => Number(b.id) === Number(ord.branch_id)) || getActiveBranch();

        const container = document.getElementById('receiptModalContent');
        document.getElementById('receiptModal').classList.remove('hidden');

        if (!Array.isArray(ord.items)) {
            container.innerHTML = `
                <div class="py-10 text-center space-y-3">
                    <i class="fa-solid fa-circle-notch fa-spin text-amber-500 text-2xl"></i>
                    <div class="text-xs font-bold text-slate-700">Loading receipt items from database...</div>
                </div>
            `;
            try {
                const res = await api('order_items', null, `&order_id=${encodeURIComponent(ord.id)}`);
                ord.items = res.items || [];
            } catch (err) {
                toast(err.message, 'error');
                ord.items = [];
            }
        }

        container.innerHTML = `
            <div class="text-center border-b-2 border-dashed border-slate-300 pb-3 mb-3">
                <div class="text-lg font-extrabold tracking-tight uppercase">${escapeHtml(comp.name || 'Literos Restaurant')}</div>
                <div class="text-xs text-slate-600">${escapeHtml(branch.name || '')} — ${escapeHtml(branch.address || '')}</div>
                <div class="text-xs text-slate-600">Tel: ${escapeHtml(branch.phone || comp.phone || '')}</div>
            </div>
            <div class="text-xs space-y-1 border-b border-dashed border-slate-300 pb-3 mb-3">
                <div class="flex justify-between"><span>RECEIPT:</span><span class="font-bold">${escapeHtml(ord.order_number)}</span></div>
                <div class="flex justify-between"><span>DATE:</span><span>${escapeHtml(ord.created_at)}</span></div>
                <div class="flex justify-between"><span>TYPE:</span><span>${escapeHtml(ord.order_type)} ${ord.table_number ? `(${escapeHtml(ord.table_number)})` : ''}</span></div>
                <div class="flex justify-between"><span>SERVER:</span><span>${escapeHtml(ord.staff_name || 'Staff')}</span></div>
                <div class="flex justify-between"><span>GUEST:</span><span>${escapeHtml(ord.customer_name)}</span></div>
            </div>
            <div class="text-xs space-y-1.5 border-b-2 border-dashed border-slate-300 pb-3 mb-3">
                ${(ord.items || []).map(i => `
                    <div>
                        <div class="flex justify-between font-semibold">
                            <span>${i.quantity}x ${escapeHtml(i.item_name)}</span>
                            <span>${money(i.line_total)}</span>
                        </div>
                        ${i.modifiers ? `<div class="text-[10px] text-slate-600 pl-3">* ${escapeHtml(i.modifiers)}</div>` : ''}
                    </div>
                `).join('')}
            </div>
            <div class="text-xs space-y-1 border-b border-dashed border-slate-300 pb-3 mb-3">
                <div class="flex justify-between"><span>SUBTOTAL</span><span>${money(ord.subtotal)}</span></div>
                ${Number(ord.discount_amount) > 0 ? `<div class="flex justify-between"><span>DISCOUNT</span><span>-${money(ord.discount_amount)}</span></div>` : ''}
                <div class="flex justify-between"><span>TAX</span><span>${money(ord.tax_amount)}</span></div>
                <div class="flex justify-between"><span>SERVICE CHARGE</span><span>${money(ord.service_charge)}</span></div>
                <div class="flex justify-between"><span>TIP</span><span>${money(ord.tip_amount)}</span></div>
                <div class="flex justify-between text-sm font-extrabold pt-1 border-t border-slate-300">
                    <span>TOTAL (${escapeHtml(ord.payment_status.toUpperCase())})</span>
                    <span>${money(ord.total_amount)}</span>
                </div>
                <div class="flex justify-between text-[11px] text-slate-600">
                    <span>PAYMENT METHOD</span>
                    <span>${escapeHtml(ord.payment_method)}</span>
                </div>
            </div>
            <div class="text-center text-[11px] text-slate-600 leading-relaxed">
                ${escapeHtml(comp.receipt_footer || 'Thank you for dining with us!')}
            </div>
        `;
        document.getElementById('receiptModal').classList.remove('hidden');
    }

    function exportSalesCsv() {
        const headers = ['Order Number', 'Branch', 'Customer', 'Type', 'Server', 'Status', 'Payment', 'Subtotal', 'Tax', 'Tip', 'Total', 'Created At'];
        const rows = state.orders.map(o => [
            o.order_number,
            o.branch_name || '',
            `"${(o.customer_name || '').replace(/"/g, '""')}"`,
            o.order_type,
            `"${(o.staff_name || '').replace(/"/g, '""')}"`,
            o.status,
            `${o.payment_status} (${o.payment_method})`,
            o.subtotal,
            o.tax_amount,
            o.tip_amount,
            o.total_amount,
            o.created_at
        ]);
        const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `literos_sales_export_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        toast('Sales ledger exported to CSV');
    }

    // =========================================================================
    // 4B. FINANCE & COFFERS TREASURY VAULT
    // =========================================================================
    function renderCoffersView() {
        const cfg = getCurrentRoleConfig();
        const s = state.coffersSummary || {};

        const branchSelect = document.getElementById('cofferFormBranchSelect');
        if (branchSelect) {
            branchSelect.innerHTML = state.branches.map(b =>
                `<option value="${b.id}" ${Number(b.id) === Number(state.activeBranchId) ? 'selected' : ''}>${escapeHtml(b.name)}</option>`
            ).join('');
        }

        // Update 6 KPI Cards
        const setEl = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };

        setEl('cofKpiTotalRevenue', money(s.total_paid_revenue || 0));
        setEl('cofKpiRevenueSub', `${(s.paid_orders_count || 0).toLocaleString()} paid orders (2023–2026)`);

        setEl('cofKpiManualDeposits', `+${money(s.manual_deposits || 0)}`);
        setEl('cofKpiManualDepositsSub', `${(s.deposits_count || 0).toLocaleString()} manual additions`);

        setEl('cofKpiGrossInflow', money(s.gross_coffers_inflow || 0));

        setEl('cofKpiGoodsWithdrawals', `-${money(s.goods_market_withdrawals || 0)}`);
        setEl('cofKpiGoodsWithdrawalsSub', `${s.goods_market_count || 0} market runs • Avg ${money(s.avg_monthly_goods_withdrawal || 8950)}/mo`);

        setEl('cofKpiNormalWithdrawals', `-${money(s.normal_withdrawals || 0)}`);
        setEl('cofKpiNormalWithdrawalsSub', `${s.normal_withdrawals_count || 0} normal withdrawals`);

        setEl('cofKpiNetBalance', money(s.net_coffers_balance || 0));
        setEl('cofKpiNetBalanceSub', `After ${money(s.total_withdrawals || 0)} withdrawals & expenses`);

        // Payment Channel Revenue Bar
        setEl('cofRevCash', money(s.cash_revenue || 0));
        setEl('cofRevMomo', money(s.momo_revenue || 0));
        setEl('cofRevQr', money(s.qr_revenue || 0));
        setEl('cofTotalWithdrawalsAll', `-${money(s.total_withdrawals || 0)}`);

        const tbody = document.getElementById('coffersTableBody');
        const tfoot = document.getElementById('coffersTableFoot');
        if (!tbody) return;

        const q = (state.coffersSearch || '').toLowerCase().trim();
        const filtered = (state.coffers || []).filter(c => {
            if (!cfg.canSwitchBranch && Number(c.branch_id) !== Number(state.activeBranchId)) {
                return false;
            }
            if (state.coffersPurposeFilter === 'Deposit' && c.entry_type !== 'Deposit') return false;
            if (state.coffersPurposeFilter === 'Withdrawal' && c.entry_type !== 'Withdrawal') return false;
            if (state.coffersPurposeFilter === 'Withdrawal for Goods / Market' && c.purpose_type !== 'Withdrawal for Goods / Market') return false;
            if (state.coffersPurposeFilter === 'Normal Withdrawal' && (c.entry_type !== 'Withdrawal' || c.purpose_type === 'Withdrawal for Goods / Market')) return false;

            if (state.coffersYearFilter !== 'all' && !String(c.transaction_date || '').startsWith(state.coffersYearFilter)) {
                return false;
            }
            if (state.coffersChannelFilter !== 'all' && c.payment_channel !== state.coffersChannelFilter) {
                return false;
            }
            if (q) {
                const hay = `${c.reference_no} ${c.purpose_type} ${c.description} ${c.recipient_or_source} ${c.branch_name} ${c.staff_name}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" class="py-12 text-center text-xs text-slate-500">No coffers entries match your current filter criteria.</td></tr>`;
            if (tfoot) tfoot.innerHTML = '';
            return;
        }

        let filteredDeposits = 0;
        let filteredWithdrawals = 0;

        tbody.innerHTML = filtered.map(c => {
            const isDeposit = c.entry_type === 'Deposit';
            const isMarketGoods = !isDeposit && c.purpose_type === 'Withdrawal for Goods / Market';

            if (isDeposit) {
                filteredDeposits += Number(c.amount);
            } else {
                filteredWithdrawals += Number(c.amount);
            }

            const badgeHtml = isDeposit
                ? `<span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-extrabold"><i class="fa-solid fa-circle-plus mr-1"></i>Manual Deposit (+)</span>`
                : isMarketGoods
                    ? `<span class="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-extrabold"><i class="fa-solid fa-basket-shopping mr-1"></i>Withdrawal for Goods / Market</span>`
                    : `<span class="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-extrabold"><i class="fa-solid fa-money-bill-transfer mr-1"></i>Normal Withdrawal</span>`;

            const channelBadge = {
                Cash: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                MoMo: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                'Bank Transfer': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
                'QR Pay': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
            }[c.payment_channel] || 'bg-slate-800 text-slate-300 border-white/10';

            return `
                <tr class="border-b border-white/5 hover:bg-white/[0.02] transition">
                    <td class="py-3 px-4 font-mono-num text-xs font-bold text-amber-400">${escapeHtml(c.reference_no)}</td>
                    <td class="py-3 px-4 font-mono-num text-xs text-slate-300">${escapeHtml(c.transaction_date)}</td>
                    <td class="py-3 px-4 text-xs text-slate-300">${escapeHtml(c.branch_name || 'HQ')}</td>
                    <td class="py-3 px-4">${badgeHtml}</td>
                    <td class="py-3 px-4 text-xs text-white max-w-md">${escapeHtml(c.description)}</td>
                    <td class="py-3 px-4 text-xs text-slate-300">${escapeHtml(c.recipient_or_source || '—')}</td>
                    <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${channelBadge}">
                            ${escapeHtml(c.payment_channel)}
                        </span>
                    </td>
                    <td class="py-3 px-4 text-xs text-slate-300">${escapeHtml(c.staff_name || 'Hajia Rabi Adam')}</td>
                    <td class="py-3 px-4 text-right font-mono-num text-xs font-extrabold ${isDeposit ? 'text-emerald-400' : 'text-rose-400'}">
                        ${isDeposit ? '+' : '-'}${money(c.amount)}
                    </td>
                    <td class="py-3 px-4 text-right whitespace-nowrap">
                        <button onclick="LiterosApp.editCofferEntry(${c.id})"
                                class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-xs text-slate-200 mr-1 transition"
                                title="Edit Entry">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        ${cfg.canDeleteExpenditure ? `
                            <button onclick="LiterosApp.deleteCofferEntry(${c.id})"
                                    class="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-600 text-xs text-rose-300 hover:text-white transition"
                                    title="Delete Entry">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        ` : ''}
                    </td>
                </tr>
            `;
        }).join('');

        if (tfoot) {
            const netFiltered = filteredDeposits - filteredWithdrawals;
            tfoot.innerHTML = `
                <tr>
                    <td colspan="8" class="py-3.5 px-4 text-right uppercase tracking-wider text-amber-400">
                        FILTERED LEDGER SUMMARY (${filtered.length} Entries — Deposits: +${money(filteredDeposits)} | Withdrawals: -${money(filteredWithdrawals)}):
                    </td>
                    <td class="py-3.5 px-4 text-right text-sm ${netFiltered >= 0 ? 'text-emerald-400' : 'text-rose-400'}">
                        ${netFiltered >= 0 ? '+' : '-'}${money(Math.abs(netFiltered))}
                    </td>
                    <td></td>
                </tr>
            `;
        }
    }

    function handleCofferEntryTypeChange(entryType) {
        const purposeSelect = document.getElementById('cofferPurposeTypeSelect');
        if (!purposeSelect) return;
        if (entryType === 'Deposit') {
            purposeSelect.innerHTML = `
                <option value="Manual Coffer Deposit">Manual Coffer Deposit (Capital / Float / Catering Cash-In)</option>
            `;
        } else {
            purposeSelect.innerHTML = `
                <option value="Withdrawal for Goods / Market">Withdrawal for Goods / Market (Ingredients / Cooking Supplies)</option>
                <option value="Normal Withdrawal">Normal Withdrawal (General / Owner / Petty / Bank)</option>
            `;
        }
    }

    function openCofferModal(entryType = 'Withdrawal', purposeType = 'Withdrawal for Goods / Market') {
        const form = document.getElementById('cofferForm');
        if (!form) return;
        form.reset();
        form.id.value = '';
        form.entry_type.value = entryType;
        handleCofferEntryTypeChange(entryType);
        form.purpose_type.value = entryType === 'Deposit' ? 'Manual Coffer Deposit' : purposeType;
        form.branch_id.value = state.activeBranchId;
        form.payment_channel.value = 'Cash';
        form.transaction_date.value = new Date().toISOString().slice(0, 10);

        document.getElementById('cofferModalTitle').textContent = entryType === 'Deposit'
            ? 'Add Money to Coffers (Manual Deposit)'
            : (purposeType === 'Withdrawal for Goods / Market'
                ? 'Withdraw from Coffers — For Goods / Market'
                : 'Withdraw from Coffers — Normal Withdrawal');
        document.getElementById('cofferModal').classList.remove('hidden');
    }

    function editCofferEntry(id) {
        const item = (state.coffers || []).find(c => Number(c.id) === Number(id));
        if (!item) return;
        const form = document.getElementById('cofferForm');
        if (!form) return;
        form.id.value = item.id;
        form.entry_type.value = item.entry_type;
        handleCofferEntryTypeChange(item.entry_type);
        form.purpose_type.value = item.purpose_type;
        form.amount.value = item.amount;
        form.payment_channel.value = item.payment_channel || 'Cash';
        form.transaction_date.value = item.transaction_date;
        form.branch_id.value = item.branch_id;
        form.recipient_or_source.value = item.recipient_or_source || '';
        form.description.value = item.description || '';

        document.getElementById('cofferModalTitle').textContent = `Edit Coffer Entry: ${item.reference_no}`;
        document.getElementById('cofferModal').classList.remove('hidden');
    }

    async function submitCofferForm(e) {
        e.preventDefault();
        const form = e.target;
        const payload = {
            id: form.id.value ? Number(form.id.value) : 0,
            entry_type: form.entry_type.value,
            purpose_type: form.purpose_type.value,
            amount: parseFloat(form.amount.value || 0),
            payment_channel: form.payment_channel.value,
            transaction_date: form.transaction_date.value,
            branch_id: Number(form.branch_id.value || state.activeBranchId),
            recipient_or_source: form.recipient_or_source.value.trim(),
            description: form.description.value.trim()
        };
        try {
            const res = await api('save_coffer_entry', payload);
            closeModal('cofferModal');
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function deleteCofferEntry(id) {
        if (!window.confirm('Delete this coffers ledger entry?')) return;
        try {
            const res = await api('delete_coffer_entry', { id });
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'info');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function exportCoffersCsv() {
        const headers = ['Ref No', 'Date', 'Branch', 'Entry Type', 'Purpose Type', 'Description', 'Recipient / Source', 'Channel', 'Authorized By', 'Amount (GHS)'];
        const rows = (state.coffers || []).map(c => [
            c.reference_no,
            c.transaction_date,
            `"${(c.branch_name || '').replace(/"/g, '""')}"`,
            c.entry_type,
            `"${(c.purpose_type || '').replace(/"/g, '""')}"`,
            `"${(c.description || '').replace(/"/g, '""')}"`,
            `"${(c.recipient_or_source || '').replace(/"/g, '""')}"`,
            c.payment_channel,
            `"${(c.staff_name || '').replace(/"/g, '""')}"`,
            c.entry_type === 'Deposit' ? c.amount : -Number(c.amount)
        ]);
        const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `shakes_and_dessert_coffers_ledger_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        toast('Finance & Coffers ledger exported to CSV');
    }

    // =========================================================================
    // 5. MENU & RECIPE STUDIO + CATEGORIES CRUD
    // =========================================================================
    function renderMenuStudioView() {
        const cfg = getCurrentRoleConfig();
        const catSelect = document.getElementById('menuFormCategorySelect');
        if (catSelect) {
            catSelect.innerHTML = state.categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
        }

        const filterSelect = document.getElementById('menuStudioCategoryFilterSelect');
        if (filterSelect) {
            filterSelect.innerHTML = `<option value="all">All Categories (${state.menuItems.length} Dishes)</option>` +
                state.categories.map(c => {
                    const cnt = state.menuItems.filter(m => Number(m.category_id) === Number(c.id)).length;
                    return `<option value="${c.id}" ${String(state.menuCategoryFilter) === String(c.id) ? 'selected' : ''}>${escapeHtml(c.name)} (${cnt})</option>`;
                }).join('');
        }

        const catCountBadge = document.getElementById('menuCategoriesCountBadge');
        if (catCountBadge) {
            catCountBadge.textContent = `${state.categories.length} Categor${state.categories.length === 1 ? 'y' : 'ies'}`;
        }

        // Render Categories CRUD Grid
        const catGrid = document.getElementById('menuCategoriesCrudGrid');
        if (catGrid) {
            if (state.categories.length === 0) {
                catGrid.innerHTML = `<div class="col-span-full py-6 text-center text-xs text-slate-500">No categories found. Click "+ Create Category" to add one.</div>`;
            } else {
                catGrid.innerHTML = state.categories.map(cat => {
                    const dishCount = state.menuItems.filter(m => Number(m.category_id) === Number(cat.id)).length;
                    const isActive = Number(cat.is_active) !== 0;
                    const isFiltered = String(state.menuCategoryFilter) === String(cat.id);
                    const colorHex = cat.color || '#f59e0b';

                    return `
                        <div onclick="LiterosApp.setMenuStudioCategoryFilter('${isFiltered ? 'all' : cat.id}')"
                             class="pos-card rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer border ${
                                 isFiltered ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-white/10'
                             } ${!isActive ? 'opacity-65' : ''}">
                            <div class="flex items-center gap-3 min-w-0">
                                <div class="w-11 h-11 rounded-xl flex items-center justify-center text-base shrink-0 shadow-md"
                                     style="background:${escapeHtml(colorHex)}22; border:1px solid ${escapeHtml(colorHex)}55; color:${escapeHtml(colorHex)}">
                                    <i class="fa-solid ${escapeHtml(cat.icon || 'fa-utensils')}"></i>
                                </div>
                                <div class="min-w-0">
                                    <div class="flex items-center gap-2">
                                        <h4 class="font-bold text-xs text-white truncate">${escapeHtml(cat.name)}</h4>
                                        ${isFiltered ? '<span class="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold">FILTERED</span>' : ''}
                                    </div>
                                    <div class="text-[11px] text-slate-400 font-mono-num flex items-center gap-2 mt-0.5">
                                        <span>${dishCount} dish${dishCount === 1 ? '' : 'es'}</span>
                                        <span>•</span>
                                        <span>Sort #${cat.sort_order ?? 10}</span>
                                        <span>•</span>
                                        <span class="truncate">${escapeHtml(cat.slug || '')}</span>
                                    </div>
                                </div>
                            </div>

                            <div class="flex items-center gap-1.5 shrink-0" onclick="event.stopPropagation()">
                                ${cfg.canManageMenu ? `
                                    <button type="button"
                                            onclick="LiterosApp.toggleCategoryStatus(${cat.id})"
                                            title="${isActive ? 'Active on POS (Click to Hide)' : 'Hidden on POS (Click to Activate)'}"
                                            class="px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                                                isActive
                                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                                    : 'bg-slate-800 text-slate-400 border-white/10'
                                            }">
                                        ${isActive ? 'POS Active' : 'Hidden'}
                                    </button>
                                    <button type="button"
                                            onclick="LiterosApp.editCategory(${cat.id})"
                                            title="Edit Category"
                                            class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-xs text-slate-200 transition">
                                        <i class="fa-solid fa-pen"></i>
                                    </button>
                                    <button type="button"
                                            onclick="LiterosApp.deleteCategory(${cat.id})"
                                            title="Delete Category"
                                            class="px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-600 text-xs text-rose-300 hover:text-white transition">
                                        <i class="fa-solid fa-trash"></i>
                                    </button>
                                ` : `
                                    <span class="px-2 py-1 rounded-lg text-[10px] font-bold border ${
                                        isActive
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                            : 'bg-slate-800 text-slate-400 border-white/10'
                                    }">${isActive ? 'POS Active' : 'Hidden'}</span>
                                `}
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        const tbody = document.getElementById('menuStudioTableBody');
        if (!tbody) return;

        const q = (state.menuSearch || '').toLowerCase().trim();
        const filteredDishes = state.menuItems.filter(item => {
            if (state.menuCategoryFilter !== 'all' && Number(item.category_id) !== Number(state.menuCategoryFilter)) {
                return false;
            }
            if (q && !item.name.toLowerCase().includes(q) && !item.sku.toLowerCase().includes(q) && !(item.category_name || '').toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });

        if (filteredDishes.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="py-10 text-center text-xs text-slate-500">No dishes match your category or search filter.</td></tr>`;
            return;
        }

        tbody.innerHTML = filteredDishes.map(item => {
            const margin = Number(item.price) > 0
                ? Math.round(((Number(item.price) - Number(item.cost)) / Number(item.price)) * 100)
                : 0;
            const lowStock = Number(item.stock_qty) <= Number(item.low_stock_threshold);
            const catColor = item.category_color || '#f59e0b';

            return `
                <tr class="border-b border-white/5 hover:bg-white/[0.02] transition">
                    <td class="py-3 px-4">
                        <div class="flex items-center gap-3">
                            ${renderDishVisual(item, 'w-11 h-11 rounded-xl', 'text-2xl')}
                            <div>
                                <div class="text-xs font-bold text-white">${escapeHtml(item.name)}</div>
                                <div class="text-[11px] text-slate-400 font-mono-num">${escapeHtml(item.sku)} • ${escapeHtml(item.course_type || 'Main')}</div>
                            </div>
                        </div>
                    </td>
                    <td class="py-3 px-4">
                        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold"
                              style="background:${escapeHtml(catColor)}1f; border:1px solid ${escapeHtml(catColor)}4d; color:${escapeHtml(catColor)}">
                            <i class="fa-solid ${escapeHtml(item.category_icon || 'fa-utensils')} text-[10px]"></i>
                            ${escapeHtml(item.category_name || 'Uncategorized')}
                        </span>
                    </td>
                    <td class="py-3 px-4 font-mono-num text-xs font-bold text-amber-400">${money(item.price)}</td>
                    <td class="py-3 px-4 font-mono-num text-xs text-slate-300">${money(item.cost)}</td>
                    <td class="py-3 px-4">
                        <span class="px-2 py-0.5 rounded-md text-xs font-mono-num font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            ${margin}% GP
                        </span>
                    </td>
                    <td class="py-3 px-4">
                        <div class="flex items-center gap-2">
                            <span class="font-mono-num text-xs font-bold ${lowStock ? 'text-rose-400' : 'text-slate-200'}">${item.stock_qty}</span>
                            <button onclick="LiterosApp.restockItem(${item.id})"
                                    class="px-2 py-0.5 rounded bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-[10px] font-semibold text-slate-300 transition"
                                    title="Quick +25 Restock">
                                +25
                            </button>
                        </div>
                    </td>
                    <td class="py-3 px-4">
                        <button onclick="LiterosApp.toggleAvailability(${item.id})"
                                class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                                    Number(item.is_available) === 1
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                        : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                }">
                            ${Number(item.is_available) === 1 ? 'In Stock' : '86\'d / Off'}
                        </button>
                    </td>
                    <td class="py-3 px-4 text-right">
                        ${cfg.canManageMenu ? `
                            <button onclick="LiterosApp.editMenuItem(${item.id})"
                                    class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 mr-1">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button onclick="LiterosApp.deleteMenuItem(${item.id})"
                                    class="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-600 text-xs text-rose-300 hover:text-white">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        ` : `<span class="text-[10px] text-slate-500 font-semibold">Stock/86 Only</span>`}
                    </td>
                </tr>
            `;
        }).join('');
    }

    function setMenuStudioCategoryFilter(catId) {
        state.menuCategoryFilter = catId;
        renderMenuStudioView();
    }

    function setMenuStudioSearch(q) {
        state.menuSearch = q;
        renderMenuStudioView();
    }

    function openNewCategoryModal() {
        const form = document.getElementById('categoryForm');
        if (!form) return;
        form.reset();
        form.id.value = '';
        form.icon.value = 'fa-ice-cream';
        form.color.value = '#f59e0b';
        form.sort_order.value = (state.categories.length + 1) * 10;
        form.is_active.checked = true;
        const preview = document.getElementById('categoryModalPreviewIcon');
        if (preview) preview.className = 'fa-solid fa-ice-cream';
        document.getElementById('categoryModalTitle').textContent = 'Create Menu Category';
        document.getElementById('categoryModal').classList.remove('hidden');
    }

    function editCategory(id) {
        const cat = state.categories.find(c => Number(c.id) === Number(id));
        if (!cat) return;
        const form = document.getElementById('categoryForm');
        if (!form) return;
        form.id.value = cat.id;
        form.name.value = cat.name || '';
        form.slug.value = cat.slug || '';
        form.icon.value = cat.icon || 'fa-utensils';
        form.color.value = cat.color || '#f59e0b';
        form.sort_order.value = cat.sort_order ?? 10;
        form.is_active.checked = Number(cat.is_active) !== 0;

        const preview = document.getElementById('categoryModalPreviewIcon');
        if (preview) preview.className = `fa-solid ${cat.icon || 'fa-utensils'}`;
        document.getElementById('categoryModalTitle').textContent = `Edit Category: ${cat.name}`;
        document.getElementById('categoryModal').classList.remove('hidden');
    }

    function pickCategoryIcon(iconClass) {
        const input = document.getElementById('categoryIconInput');
        if (input) input.value = iconClass;
        const preview = document.getElementById('categoryModalPreviewIcon');
        if (preview) preview.className = `fa-solid ${iconClass}`;
    }

    async function submitCategoryForm(e) {
        e.preventDefault();
        const form = e.target;
        const payload = {
            id: form.id.value ? Number(form.id.value) : 0,
            name: form.name.value.trim(),
            slug: form.slug.value.trim(),
            icon: form.icon.value.trim() || 'fa-utensils',
            color: form.color.value || '#f59e0b',
            sort_order: Number(form.sort_order.value || 10),
            is_active: form.is_active.checked ? 1 : 0
        };
        try {
            const res = await api('save_category', payload);
            closeModal('categoryModal');
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function toggleCategoryStatus(id) {
        try {
            const res = await api('toggle_category_status', { id });
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'info');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function deleteCategory(id) {
        const cat = state.categories.find(c => Number(c.id) === Number(id));
        if (!cat) return;
        const dishCount = state.menuItems.filter(m => Number(m.category_id) === Number(id)).length;
        const msg = dishCount > 0
            ? `Delete category "${cat.name}"? Its ${dishCount} dish(es) will be automatically reassigned to another category so no menu items are lost.`
            : `Delete category "${cat.name}"?`;
        if (!window.confirm(msg)) return;

        try {
            const res = await api('delete_category', { id });
            if (String(state.menuCategoryFilter) === String(id)) {
                state.menuCategoryFilter = 'all';
            }
            if (String(state.posCategoryId) === String(id)) {
                state.posCategoryId = 'all';
            }
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'info');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function setMenuVisualMode(mode) {
        state.menuVisualMode = mode === 'image' ? 'image' : 'emoji';
        const isImg = state.menuVisualMode === 'image';

        const btnEmoji = document.getElementById('btnVisualModeEmoji');
        const btnImage = document.getElementById('btnVisualModeImage');
        const emojiPanel = document.getElementById('menuVisualEmojiPanel');
        const imagePanel = document.getElementById('menuVisualImagePanel');

        if (btnEmoji && btnImage) {
            btnEmoji.className = isImg
                ? 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-400 hover:text-white transition'
                : 'px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-500 text-slate-950 transition';
            btnImage.className = isImg
                ? 'px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-500 text-slate-950 transition'
                : 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-400 hover:text-white transition';
        }
        if (emojiPanel) emojiPanel.classList.toggle('hidden', isImg);
        if (imagePanel) imagePanel.classList.toggle('hidden', !isImg);
    }

    function updateMenuEmojiPreview(val) {
        const box = document.getElementById('menuEmojiPreviewBox');
        if (box) box.textContent = String(val || '').trim() || '🍽️';
    }

    function updateMenuImagePreview(url, statusText = null) {
        const urlInput = document.getElementById('menuImageUrlInput');
        const imgTag = document.getElementById('menuImagePreviewTag');
        const placeholder = document.getElementById('menuImagePlaceholderIcon');
        const clearBtn = document.getElementById('btnClearMenuImage');
        const statusEl = document.getElementById('menuImageStatusText');

        const cleanUrl = (url || '').trim();
        if (urlInput) urlInput.value = cleanUrl;

        if (cleanUrl) {
            if (imgTag) {
                imgTag.src = cleanUrl;
                imgTag.classList.remove('hidden');
            }
            if (placeholder) placeholder.classList.add('hidden');
            if (clearBtn) clearBtn.classList.remove('hidden');
        } else {
            if (imgTag) {
                imgTag.src = '';
                imgTag.classList.add('hidden');
            }
            if (placeholder) placeholder.classList.remove('hidden');
            if (clearBtn) clearBtn.classList.add('hidden');
        }

        if (statusEl && statusText !== null) {
            statusEl.textContent = statusText;
        }
    }

    function clearMenuImage() {
        const fileInput = document.getElementById('menuImageFileInput');
        if (fileInput) fileInput.value = '';
        updateMenuImagePreview('', 'JPG, PNG, WebP or GIF (max 5 MB)');
    }

    async function handleMenuImageSelect(event) {
        const file = event.target?.files?.[0];
        if (!file) return;

        if (!file.type || !file.type.startsWith('image/')) {
            toast('Please select a valid image file (JPG, PNG, WebP, or GIF).', 'error');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            toast('Image size must be 5 MB or less.', 'error');
            return;
        }

        const actorId = state.activeStaff?.id || 0;
        const formData = new FormData();
        formData.append('image', file);
        if (actorId) formData.append('actor_staff_id', String(actorId));

        state.menuImageUploading = true;
        const statusEl = document.getElementById('menuImageStatusText');
        if (statusEl) statusEl.textContent = `Uploading ${file.name}...`;

        try {
            const url = `api/index.php?action=upload_menu_image${actorId ? `&actor_staff_id=${actorId}` : ''}`;
            const res = await fetch(url, { method: 'POST', body: formData });
            const data = await res.json();
            if (!res.ok || data.ok === false) {
                throw new Error(data.error || 'Image upload failed');
            }
            updateMenuImagePreview(data.image_url, `Uploaded: ${file.name}`);
            setMenuVisualMode('image');
            toast(data.message || 'Dish image uploaded');
        } catch (err) {
            updateMenuImagePreview(document.getElementById('menuImageUrlInput')?.value || '', 'Upload failed — try another image');
            toast(err.message, 'error');
        } finally {
            state.menuImageUploading = false;
        }
    }

    function openNewMenuModal() {
        const form = document.getElementById('menuItemForm');
        form.reset();
        form.id.value = '';
        form.image_emoji.value = '🍽️';
        updateMenuEmojiPreview('🍽️');
        clearMenuImage();
        setMenuVisualMode('emoji');
        document.getElementById('menuModalTitle').textContent = 'Create Culinary Dish';
        document.getElementById('menuItemModal').classList.remove('hidden');
    }

    function editMenuItem(id) {
        const item = state.menuItems.find(m => Number(m.id) === Number(id));
        if (!item) return;
        const form = document.getElementById('menuItemForm');
        form.id.value = item.id;
        form.category_id.value = item.category_id;
        form.sku.value = item.sku;
        form.name.value = item.name;
        form.description.value = item.description;
        form.price.value = item.price;
        form.cost.value = item.cost;
        form.course_type.value = item.course_type;
        form.prep_time_mins.value = item.prep_time_mins;
        form.stock_qty.value = item.stock_qty;
        form.image_emoji.value = item.image_emoji || '🍽️';
        form.modifiers.value = (item.modifiers || []).join(', ');
        form.is_popular.checked = Number(item.is_popular) === 1;

        updateMenuEmojiPreview(form.image_emoji.value);
        const fileInput = document.getElementById('menuImageFileInput');
        if (fileInput) fileInput.value = '';

        const existingImg = (item.image_url || '').trim();
        if (existingImg) {
            updateMenuImagePreview(existingImg, 'Current uploaded image');
            setMenuVisualMode('image');
        } else {
            clearMenuImage();
            setMenuVisualMode('emoji');
        }

        document.getElementById('menuModalTitle').textContent = `Edit Dish: ${item.name}`;
        document.getElementById('menuItemModal').classList.remove('hidden');
    }

    async function submitMenuItem(e) {
        e.preventDefault();
        if (state.menuImageUploading) {
            toast('Please wait for the dish image upload to finish.', 'warning');
            return;
        }
        const form = e.target;
        const selectedImgUrl = (document.getElementById('menuImageUrlInput')?.value || '').trim();
        if (state.menuVisualMode === 'image' && !selectedImgUrl) {
            toast('Please upload a dish image or switch to Emoji Icon.', 'error');
            return;
        }

        const payload = {
            id: form.id.value ? Number(form.id.value) : 0,
            category_id: Number(form.category_id.value),
            sku: form.sku.value,
            name: form.name.value,
            description: form.description.value,
            price: parseFloat(form.price.value),
            cost: parseFloat(form.cost.value),
            course_type: form.course_type.value,
            prep_time_mins: Number(form.prep_time_mins.value),
            stock_qty: Number(form.stock_qty.value),
            image_emoji: form.image_emoji.value || '🍽️',
            image_url: state.menuVisualMode === 'image' ? selectedImgUrl : '',
            modifiers: form.modifiers.value,
            is_popular: form.is_popular.checked ? 1 : 0,
            is_available: 1
        };
        try {
            const res = await api('save_menu_item', payload);
            closeModal('menuItemModal');
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function toggleAvailability(id) {
        try {
            const res = await api('toggle_menu_availability', { id });
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function restockItem(id) {
        try {
            const res = await api('restock_menu_item', { id, add_qty: 25 });
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function deleteMenuItem(id) {
        try {
            const res = await api('delete_menu_item', { id });
            await loadBootstrap(state.activeBranchId);
            toast(res.message, 'info');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 6. SALES PERSONNEL / STAFF & PIN SWITCHER
    // =========================================================================
    function renderStaffView() {
        const branchSelect = document.getElementById('staffFormBranchSelect');
        if (branchSelect) {
            branchSelect.innerHTML = state.branches.map(b => `<option value="${b.id}">${escapeHtml(b.name)}</option>`).join('');
        }

        const grid = document.getElementById('staffCardsGrid');
        if (!grid) return;

        grid.innerHTML = state.staff.map(s => {
            const commissionEarned = (Number(s.total_sales) * (Number(s.commission_rate) / 100));
            const isCurrent = state.activeStaff && Number(state.activeStaff.id) === Number(s.id);

            return `
                <div class="glass-panel rounded-2xl p-5 flex flex-col justify-between border ${isCurrent ? 'border-amber-500/60' : 'border-white/10'}">
                    <div>
                        <div class="flex items-start justify-between gap-3 mb-4">
                            <div class="flex items-center gap-3">
                                <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-base font-extrabold text-slate-950 shadow-lg"
                                     style="background:${escapeHtml(s.avatar_color || '#f59e0b')}">
                                    ${escapeHtml(s.full_name.slice(0, 2).toUpperCase())}
                                </div>
                                <div>
                                    <h4 class="font-bold text-white text-sm flex items-center gap-2">
                                        ${escapeHtml(s.full_name)}
                                        ${isCurrent ? '<span class="px-2 py-0.5 text-[10px] rounded-md bg-amber-500 text-slate-950 font-extrabold">ACTIVE</span>' : ''}
                                    </h4>
                                    <p class="text-xs text-amber-400 font-semibold">${escapeHtml(s.role)} • ${escapeHtml(s.branch_name || '')}</p>
                                    <p class="text-[11px] text-slate-400 font-mono-num mt-0.5">${escapeHtml(s.employee_code)} • PIN: <span class="text-white font-bold">${state.isProduction ? '••••' : escapeHtml(s.pin_code)}</span></p>
                                </div>
                            </div>
                        </div>

                        <div class="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-950/80 border border-white/5 mb-4 text-center">
                            <div>
                                <div class="text-[10px] text-slate-400">Orders</div>
                                <div class="font-mono-num text-xs font-bold text-white mt-0.5">${s.total_orders}</div>
                            </div>
                            <div>
                                <div class="text-[10px] text-slate-400">Sales Volume</div>
                                <div class="font-mono-num text-xs font-bold text-emerald-400 mt-0.5">${money(s.total_sales)}</div>
                            </div>
                            <div>
                                <div class="text-[10px] text-slate-400">Commission (${s.commission_rate}%)</div>
                                <div class="font-mono-num text-xs font-bold text-amber-300 mt-0.5">${money(commissionEarned)}</div>
                            </div>
                        </div>
                    </div>

                    <div class="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                        <button onclick="LiterosApp.setActiveOperator(${s.id})"
                                class="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-xs font-bold text-slate-200 transition">
                            <i class="fa-solid fa-id-badge mr-1"></i>Switch Operator
                        </button>
                        <button onclick="LiterosApp.editStaffMember(${s.id})"
                                class="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 border border-white/10">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    function setActiveOperator(staffId) {
        const s = state.staff.find(item => Number(item.id) === Number(staffId));
        if (!s) return;
        state.activeStaff = s;
        renderAll();
        toast(`POS Operator switched to ${s.full_name} (${s.role})`);
    }

    function openNewStaffModal() {
        const form = document.getElementById('staffForm');
        form.reset();
        form.id.value = '';
        form.branch_id.value = state.activeBranchId;
        if (form.pin_code) {
            form.pin_code.required = true;
            form.pin_code.placeholder = state.isProduction ? 'Enter new operator PIN' : '8888';
        }
        document.getElementById('staffModalTitle').textContent = 'Onboard Sales Personnel';
        document.getElementById('staffModal').classList.remove('hidden');
    }

    function editStaffMember(id) {
        const s = state.staff.find(item => Number(item.id) === Number(id));
        if (!s) return;
        const form = document.getElementById('staffForm');
        form.id.value = s.id;
        form.branch_id.value = s.branch_id;
        form.employee_code.value = s.employee_code;
        form.full_name.value = s.full_name;
        form.role.value = s.role;
        if (form.pin_code) {
            form.pin_code.value = state.isProduction ? '' : s.pin_code;
            form.pin_code.required = !state.isProduction;
            form.pin_code.placeholder = state.isProduction ? 'Leave blank to keep existing PIN' : '8888';
        }
        form.email.value = s.email || '';
        form.phone.value = s.phone || '';
        form.hourly_rate.value = s.hourly_rate;
        form.commission_rate.value = s.commission_rate;
        form.avatar_color.value = s.avatar_color || '#f59e0b';

        document.getElementById('staffModalTitle').textContent = `Edit Personnel: ${s.full_name}`;
        document.getElementById('staffModal').classList.remove('hidden');
    }

    async function submitStaffForm(e) {
        e.preventDefault();
        const form = e.target;
        const payload = {
            id: form.id.value ? Number(form.id.value) : 0,
            branch_id: Number(form.branch_id.value),
            employee_code: form.employee_code.value,
            full_name: form.full_name.value,
            role: form.role.value,
            pin_code: form.pin_code.value,
            email: form.email.value,
            phone: form.phone.value,
            hourly_rate: parseFloat(form.hourly_rate.value),
            commission_rate: parseFloat(form.commission_rate.value),
            avatar_color: form.avatar_color.value,
            is_active: 1
        };
        try {
            const res = await api('save_staff', payload);
            closeModal('staffModal');
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function submitPinSwitch(e) {
        e.preventDefault();
        const pin = document.getElementById('quickPinInput').value.trim();
        try {
            const res = await api('verify_pin', { pin_code: pin });
            state.activeStaff = res.staff;
            try { localStorage.setItem('literos_auth_staff_id', String(res.staff.id)); } catch (_) {}
            document.getElementById('quickPinInput').value = '';
            closeModal('pinModal');
            renderAll();
            toast(res.message, 'success');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 6B. FULL LOGIN SCREEN, SEEDED CREDENTIALS DIRECTORY & LOGOUT
    // =========================================================================
    function setLoginBranchFilter(bFilter) {
        state.loginBranchFilter = String(bFilter);
        document.querySelectorAll('.login-bfilter-btn').forEach(btn => {
            const active = String(btn.dataset.bfilter) === state.loginBranchFilter;
            btn.className = `login-bfilter-btn px-2.5 py-1 rounded-lg text-[11px] transition ${
                active
                    ? 'bg-amber-500 text-slate-950 font-extrabold'
                    : 'bg-slate-900 border border-white/10 text-slate-300 font-semibold hover:text-white'
            }`;
        });
        renderLoginCredentialsScreen();
    }

    function renderLoginCredentialsScreen() {
        const comp = state.company || {};
        const logoEl = document.getElementById('loginBrandLogo');
        const nameEl = document.getElementById('loginBrandName');
        if (logoEl) logoEl.textContent = comp.logo_text || 'SD';
        if (nameEl) nameEl.textContent = comp.name || 'Shakes and Dessert';

        const listEl = document.getElementById('loginDemoCredentialsList');
        if (!listEl || state.isProduction) return;

        const roleBadges = {
            Admin: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
            Manager: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
            Cashier: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
            Waiter: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
            Chef: 'bg-rose-500/20 text-rose-300 border-rose-500/40'
        };

        const filteredStaff = state.staff.filter(s => {
            if (state.loginBranchFilter === 'all') return true;
            if (s.role === 'Admin') return true; // Always show Owner Hajia Rabi Adam at top
            return String(s.branch_id) === String(state.loginBranchFilter);
        });

        listEl.innerHTML = filteredStaff.map(s => {
            const roleCfg = ROLE_PERMISSIONS[s.role] || ROLE_PERMISSIONS.Waiter;
            return `
            <div onclick="LiterosApp.fillLoginDemoCredential('${escapeHtml(s.email || s.employee_code)}', '${escapeHtml(s.pin_code)}')"
                 class="p-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800/90 border border-white/10 hover:border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-pointer transition group">
                <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold text-slate-950 shrink-0 shadow"
                         style="background:${escapeHtml(s.avatar_color || '#f59e0b')}">
                        ${escapeHtml(s.full_name.slice(0, 2).toUpperCase())}
                    </div>
                    <div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-bold text-white group-hover:text-amber-300 transition">${escapeHtml(s.full_name)}</span>
                            <span class="px-2 py-0.5 rounded-md text-[10px] font-bold border ${roleBadges[s.role] || 'bg-slate-800 text-slate-300'}">
                                ${escapeHtml(s.role === 'Waiter' ? (String(s.full_name || '').includes('Waitress') ? 'Waitress' : 'Waiter') : s.role)}
                            </span>
                        </div>
                        <div class="text-[11px] text-slate-400 mt-0.5">
                            <span class="font-mono-num text-slate-300">${escapeHtml(s.email || s.employee_code)}</span>
                            • ${escapeHtml(s.branch_name || 'Kumasi HQ')}
                        </div>
                        <div class="text-[10px] text-amber-400/90 mt-0.5">
                            <i class="fa-solid fa-shield-halved mr-1"></i>${escapeHtml(roleCfg.label)}
                        </div>
                    </div>
                </div>

                <div class="flex items-center justify-between sm:justify-end gap-2.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/5">
                    <div class="text-right">
                        <div class="text-[10px] uppercase tracking-wider text-slate-400">ID / PIN Code</div>
                        <div class="font-mono-num text-xs font-extrabold text-amber-400">
                            ${escapeHtml(s.employee_code)} / <span class="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">${escapeHtml(s.pin_code)}</span>
                        </div>
                    </div>
                    <button type="button"
                            onclick="event.stopPropagation(); LiterosApp.quickLoginAs('${escapeHtml(s.email || s.employee_code)}', '${escapeHtml(s.pin_code)}')"
                            class="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition shrink-0">
                        Quick Sign-In
                    </button>
                </div>
            </div>
        `}).join('');
    }

    function fillLoginDemoCredential(identifier, pin) {
        const idInput = document.getElementById('loginIdentifierInput');
        const pinInput = document.getElementById('loginPinInput');
        if (idInput) idInput.value = identifier;
        if (pinInput) pinInput.value = pin;
        toast(`Filled credentials for ${identifier} (PIN: ${pin})`, 'info');
    }

    function appendLoginPin(digit) {
        const pinInput = document.getElementById('loginPinInput');
        if (!pinInput) return;
        if (pinInput.value.length < 10) {
            pinInput.value += String(digit);
        }
    }

    function clearLoginPin() {
        const pinInput = document.getElementById('loginPinInput');
        if (pinInput) pinInput.value = '';
    }

    function backspaceLoginPin() {
        const pinInput = document.getElementById('loginPinInput');
        if (pinInput) pinInput.value = pinInput.value.slice(0, -1);
    }

    async function quickLoginAs(identifier, pin) {
        fillLoginDemoCredential(identifier, pin);
        await performLogin(identifier, pin);
    }

    async function submitLoginScreen(e) {
        if (e) e.preventDefault();
        const identifier = document.getElementById('loginIdentifierInput')?.value.trim() || '';
        const pin = document.getElementById('loginPinInput')?.value.trim() || '';
        await performLogin(identifier, pin);
    }

    async function performLogin(identifier, pin) {
        try {
            const res = await api('login', { identifier, pin_code: pin });
            state.activeStaff = res.staff;
            try { localStorage.setItem('literos_auth_staff_id', String(res.staff.id)); } catch (_) {}

            // Route operator to their role's primary default workspace tab
            const roleCfg = getCurrentRoleConfig();
            state.activeTab = roleCfg.defaultTab;
            document.querySelectorAll('.view-section').forEach(sec => {
                sec.classList.toggle('hidden', sec.id !== `view-${state.activeTab}`);
            });
            document.querySelectorAll('.nav-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
            });

            // If staff belongs to a specific branch, switch terminal to their branch
            if (res.staff.branch_id && Number(res.staff.branch_id) !== Number(state.activeBranchId)) {
                state.activeBranchId = Number(res.staff.branch_id);
                await loadBootstrap(state.activeBranchId);
            } else {
                renderAll();
            }

            document.getElementById('loginPinInput').value = '';
            document.getElementById('loginScreenOverlay')?.classList.add('hidden');
            toast(`${res.message} • Workspace: ${roleCfg.label}`, 'success');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function logoutSession() {
        const prevName = state.activeStaff?.full_name || 'Operator';
        try { localStorage.removeItem('literos_auth_staff_id'); } catch (_) {}
        const pinInput = document.getElementById('loginPinInput');
        if (pinInput) pinInput.value = '';
        renderLoginCredentialsScreen();
        document.getElementById('loginScreenOverlay')?.classList.remove('hidden');
        toast(`${prevName} signed out. Terminal locked.`, 'info');
    }

    // =========================================================================
    // 7. MULTI-BRANCH MANAGEMENT
    // =========================================================================
    function renderBranchesView() {
        const grid = document.getElementById('branchesGrid');
        if (!grid) return;

        grid.innerHTML = state.branches.map(b => {
            const m = state.branchMetrics.find(bm => Number(bm.id) === Number(b.id)) || {};
            const isCurrent = Number(b.id) === Number(state.activeBranchId);

            return `
                <div class="glass-panel rounded-2xl p-6 flex flex-col justify-between border-2 ${isCurrent ? 'border-amber-500/60' : 'border-white/10'}">
                    <div>
                        <div class="flex items-start justify-between gap-2 mb-3">
                            <div>
                                <span class="px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-mono-num text-xs font-bold border border-amber-500/30">
                                    ${escapeHtml(b.code)}
                                </span>
                                <h3 class="text-base font-bold text-white mt-2">${escapeHtml(b.name)}</h3>
                                <p class="text-xs text-slate-400"><i class="fa-solid fa-location-dot mr-1 text-amber-400"></i>${escapeHtml(b.address)}</p>
                            </div>
                            ${isCurrent ? `<span class="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">Active Terminal</span>` : ''}
                        </div>

                        <div class="text-xs text-slate-300 space-y-1 my-4 p-3 rounded-xl bg-slate-950/70 border border-white/5">
                            <div class="flex justify-between"><span>Manager:</span><span class="font-semibold text-white">${escapeHtml(b.manager_name)}</span></div>
                            <div class="flex justify-between"><span>Hours:</span><span>${escapeHtml(b.opening_hours)}</span></div>
                            <div class="flex justify-between"><span>Phone:</span><span>${escapeHtml(b.phone)}</span></div>
                            <div class="flex justify-between"><span>Tax Rate:</span><span class="font-mono-num">${b.tax_override !== null && b.tax_override !== '' ? `${b.tax_override}% (Branch Override)` : `${state.company.tax_rate || 8.25}% (Company Default)`}</span></div>
                        </div>

                        <div class="grid grid-cols-3 gap-2 text-center mb-4">
                            <div class="p-2.5 rounded-xl bg-slate-900/90 border border-white/5">
                                <div class="text-[10px] text-slate-400">Revenue</div>
                                <div class="font-mono-num text-xs font-bold text-emerald-400 mt-0.5">${money(m.revenue || 0)}</div>
                            </div>
                            <div class="p-2.5 rounded-xl bg-slate-900/90 border border-white/5">
                                <div class="text-[10px] text-slate-400">Orders</div>
                                <div class="font-mono-num text-xs font-bold text-white mt-0.5">${m.order_count || 0}</div>
                            </div>
                            <div class="p-2.5 rounded-xl bg-slate-900/90 border border-white/5">
                                <div class="text-[10px] text-slate-400">Floor Tables</div>
                                <div class="font-mono-num text-xs font-bold text-amber-300 mt-0.5">${m.occupied_tables || 0}/${m.total_tables || 0}</div>
                            </div>
                        </div>
                    </div>

                    <div class="flex items-center gap-2 pt-3 border-t border-white/10">
                        <button onclick="LiterosApp.switchBranch(${b.id})"
                                class="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition">
                            Switch POS to Branch
                        </button>
                        <button onclick="LiterosApp.editBranch(${b.id})"
                                class="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    function openNewBranchModal() {
        const form = document.getElementById('branchForm');
        form.reset();
        form.id.value = '';
        document.getElementById('branchModalTitle').textContent = 'Launch New Restaurant Branch';
        document.getElementById('branchModal').classList.remove('hidden');
    }

    function editBranch(id) {
        const b = state.branches.find(item => Number(item.id) === Number(id));
        if (!b) return;
        const form = document.getElementById('branchForm');
        form.id.value = b.id;
        form.code.value = b.code;
        form.name.value = b.name;
        form.city.value = b.city;
        form.address.value = b.address;
        form.phone.value = b.phone;
        form.manager_name.value = b.manager_name;
        form.opening_hours.value = b.opening_hours;
        form.tax_override.value = b.tax_override !== null ? b.tax_override : '';

        document.getElementById('branchModalTitle').textContent = `Edit Branch: ${b.name}`;
        document.getElementById('branchModal').classList.remove('hidden');
    }

    async function submitBranchForm(e) {
        e.preventDefault();
        const form = e.target;
        const payload = {
            id: form.id.value ? Number(form.id.value) : 0,
            code: form.code.value,
            name: form.name.value,
            city: form.city.value,
            address: form.address.value,
            phone: form.phone.value,
            manager_name: form.manager_name.value,
            opening_hours: form.opening_hours.value,
            tax_override: form.tax_override.value
        };
        try {
            const res = await api('save_branch', payload);
            closeModal('branchModal');
            await loadBootstrap(res.branch_id || state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 8. COMPANY HQ PROFILE & CONFIGURATION
    // =========================================================================
    function renderCompanyView() {
        const form = document.getElementById('companyProfileForm');
        if (!form || !state.company) return;
        const c = state.company;
        form.name.value = c.name || '';
        if (form.owner_name) form.owner_name.value = c.owner_name || 'Hajia Rabi Adam';
        form.tagline.value = c.tagline || '';
        form.logo_text.value = c.logo_text || 'SD';
        form.currency_symbol.value = c.currency_symbol || 'GHS ';
        form.currency_code.value = c.currency_code || 'GHS';
        form.tax_rate.value = c.tax_rate ?? 6.0;
        form.service_charge_rate.value = c.service_charge_rate ?? 2.5;
        form.email.value = c.email || '';
        form.phone.value = c.phone || '';
        form.address.value = c.address || '';
        form.receipt_footer.value = c.receipt_footer || '';
    }

    async function submitCompanyProfile(e) {
        e.preventDefault();
        const form = e.target;
        const payload = {
            name: form.name.value,
            owner_name: form.owner_name ? form.owner_name.value : 'Hajia Rabi Adam',
            tagline: form.tagline.value,
            logo_text: form.logo_text.value,
            currency_symbol: form.currency_symbol.value,
            currency_code: form.currency_code.value,
            tax_rate: parseFloat(form.tax_rate.value),
            service_charge_rate: parseFloat(form.service_charge_rate.value),
            email: form.email.value,
            phone: form.phone.value,
            address: form.address.value,
            receipt_footer: form.receipt_footer.value
        };
        try {
            const res = await api('save_company_profile', payload);
            await loadBootstrap(state.activeBranchId);
            toast(res.message);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function resetDemoDatabase() {
        try {
            const res = await api('reset_demo_data', {});
            clearCart();
            await loadBootstrap(1);
            toast(res.message, 'info');
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    // =========================================================================
    // 8B. EXECUTIVE REPORTS & BUSINESS INTELLIGENCE SUITE
    // =========================================================================
    const reportCharts = {
        dailyTrend: null,
        paymentMix: null,
        orderTypeMix: null,
        categoryMix: null
    };
    let latestReportData = null;
    let reportPage = 1;
    let reportPageSize = 100; // 50, 100, 250, 500, or 'all'

    function renderReportsFilterOptions() {
        const branchSel = document.getElementById('repBranchSelect');
        if (branchSel) {
            const currentVal = branchSel.value || '0';
            branchSel.innerHTML = `<option value="0">All Branches (Consolidated)</option>` +
                state.branches.map(b => `<option value="${b.id}">${escapeHtml(b.code)} — ${escapeHtml(b.name)}</option>`).join('');
            branchSel.value = currentVal;
        }

        const staffSel = document.getElementById('repStaffSelect');
        if (staffSel) {
            const currentStaff = staffSel.value || '0';
            staffSel.innerHTML = `<option value="0">All Personnel</option>` +
                state.staff.map(s => `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.role)})</option>`).join('');
            staffSel.value = currentStaff;
        }
    }

    function setReportDatePreset(preset) {
        const fromEl = document.getElementById('repFromDate');
        const toEl = document.getElementById('repToDate');
        if (!fromEl || !toEl) return;

        const now = new Date();
        const fmt = (d) => d.toISOString().slice(0, 10);

        if (preset === 'today') {
            fromEl.value = fmt(now);
            toEl.value = fmt(now);
        } else if (preset === '7days') {
            const past = new Date(now.getTime() - 7 * 86400000);
            fromEl.value = fmt(past);
            toEl.value = fmt(now);
        } else if (preset === '30days') {
            const past = new Date(now.getTime() - 30 * 86400000);
            fromEl.value = fmt(past);
            toEl.value = fmt(now);
        } else if (preset === '2023') {
            fromEl.value = '2023-01-01';
            toEl.value = '2023-12-31';
        } else if (preset === '2024') {
            fromEl.value = '2024-01-01';
            toEl.value = '2024-12-31';
        } else if (preset === '2025') {
            fromEl.value = '2025-01-01';
            toEl.value = '2025-12-31';
        } else if (preset === '2026') {
            fromEl.value = '2026-01-01';
            toEl.value = fmt(now);
        } else {
            fromEl.value = '';
            toEl.value = '';
        }
        loadReportsData();
    }

    function resetReportFilters() {
        const form = document.getElementById('reportsFilterForm');
        if (form) form.reset();
        loadReportsData();
    }

    async function runReportQuery(e) {
        if (e) e.preventDefault();
        await loadReportsData();
        toast('Report filters applied', 'info');
    }

    async function loadReportsData() {
        const params = new URLSearchParams({
            from_date: document.getElementById('repFromDate')?.value || '',
            to_date: document.getElementById('repToDate')?.value || '',
            branch_id: document.getElementById('repBranchSelect')?.value || '0',
            order_type: document.getElementById('repOrderType')?.value || 'all',
            payment_method: document.getElementById('repPaymentMethod')?.value || 'all',
            payment_status: document.getElementById('repPaymentStatus')?.value || 'all',
            order_status: document.getElementById('repOrderStatus')?.value || 'all',
            staff_id: document.getElementById('repStaffSelect')?.value || '0',
            search: document.getElementById('repSearchInput')?.value || ''
        });

        renderReportsSkeletons();

        try {
            const data = await api('reports_query', null, '&' + params.toString());
            latestReportData = data;
            reportPage = 1;
            renderReportKpis(data.kpis);
            renderReportCharts(data);
            renderReportTables(data);
        } catch (err) {
            toast(err.message, 'error');
        } finally {
            setChartLoadingState(false);
        }
    }

    function renderReportKpis(k) {
        if (!k) return;
        document.getElementById('repKpiGrossRevenue').textContent = money(k.gross_revenue);
        document.getElementById('repKpiPaidSplit').textContent = `Daily Avg: ${money(k.avg_daily_revenue || 0)} (${k.active_days_count || 1}d)`;

        document.getElementById('repKpiNetSales').textContent = money(k.net_subtotal);
        document.getElementById('repKpiDiscounts').textContent = `Tax+Svc: ${money(k.total_tax + k.total_service_charge)} • Tips: ${money(k.total_tips)}`;

        document.getElementById('repKpiGrossProfit').textContent = money(k.gross_profit);
        document.getElementById('repKpiMarginPct').textContent = `COGS: ${money(k.total_cogs)} (${k.gross_margin_pct}% Margin)`;

        document.getElementById('repKpiTaxService').textContent = `-${money(k.total_expenditures || 0)}`;
        document.getElementById('repKpiTaxBreakdown').textContent = `${k.expenditures_count || 0} expense vouchers recorded`;

        document.getElementById('repKpiTips').textContent = money(k.net_operating_profit ?? k.gross_profit);
        document.getElementById('repKpiGuestsCount').textContent = `${k.net_operating_margin_pct ?? k.gross_margin_pct}% Net Operating Margin`;

        document.getElementById('repKpiOrdersCount').textContent = `${k.valid_orders.toLocaleString()} orders`;
        document.getElementById('repKpiAvgCheck').textContent = `${k.total_guests.toLocaleString()} guests • Avg: ${money(k.avg_order_value)}`;

        // Foot Traffic & Store Visitor Intelligence KPIs
        const ft = latestReportData?.foot_traffic || {};
        const physicalVis = Number(ft.in_store_visitors ?? k.in_store_visitors ?? k.total_guests ?? 0);
        const estDoorFootfall = Number(ft.estimated_walk_in_footfall ?? k.estimated_walk_in_footfall ?? Math.round(physicalVis * 1.12));
        const dineInVis = Number(ft.dine_in_visitors ?? 0);
        const takeawayVis = Number(ft.takeaway_visitors ?? 0);
        const dailyFtAvg = Number(ft.avg_daily_foot_traffic ?? k.avg_daily_foot_traffic ?? 0);
        const partySize = Number(ft.avg_party_size ?? k.avg_party_size ?? 0);
        const spendPerVis = Number(ft.spend_per_visitor ?? k.spend_per_visitor ?? 0);

        const elPhys = document.getElementById('repFtPhysicalVisitors');
        if (elPhys) elPhys.textContent = `${physicalVis.toLocaleString()} visitors`;
        const elPhysSub = document.getElementById('repFtPhysicalSub');
        if (elPhysSub) elPhysSub.textContent = `Est. Door Footfall: ${estDoorFootfall.toLocaleString()} • All Guests: ${Number(k.total_guests || 0).toLocaleString()}`;

        const elDaily = document.getElementById('repFtDailyAvg');
        if (elDaily) elDaily.textContent = `${dailyFtAvg.toLocaleString()} visitors / day`;
        const elDailySub = document.getElementById('repFtDailySub');
        if (elDailySub) elDailySub.textContent = `Dine-In: ${dineInVis.toLocaleString()} • Counter Walk-Ins: ${takeawayVis.toLocaleString()}`;

        const elPeak = document.getElementById('repFtPeakWindow');
        if (elPeak) elPeak.textContent = ft.peak_hour_label || '18:00 – 19:00';
        const elPeakSub = document.getElementById('repFtPeakSub');
        if (elPeakSub) {
            elPeakSub.textContent = `Busiest Day: ${ft.peak_dow_name || 'Sunday'} (${Number(ft.peak_dow_avg_visitors || 0).toLocaleString()} visitors/day)`;
        }

        const elParty = document.getElementById('repFtPartySpend');
        if (elParty) elParty.textContent = `${partySize.toFixed(1)} guests / order`;
        const elPartySub = document.getElementById('repFtPartySub');
        if (elPartySub) elPartySub.textContent = `Avg Spend: ${money(spendPerVis)} / visitor`;
    }

    function renderReportCharts(data) {
        if (typeof Chart === 'undefined') return;

        const isLight = state.theme === 'light';
        const gridColor = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.05)';
        const sliceBorderColor = isLight ? '#ffffff' : '#090b10';

        Chart.defaults.color = isLight ? '#475569' : '#94a3b8';
        Chart.defaults.font.family = '"Plus Jakarta Sans", sans-serif';

        // 1. Daily/Monthly Revenue, Gross Profit & Expenditures Trend Chart
        const dailyCtx = document.getElementById('repDailyTrendChart')?.getContext('2d');
        if (dailyCtx) {
            if (reportCharts.dailyTrend) reportCharts.dailyTrend.destroy();
            const labels = (data.daily_trend || []).map(d => d.date);
            const revData = (data.daily_trend || []).map(d => d.gross_revenue);
            const profitData = (data.daily_trend || []).map(d => d.gross_profit);
            const expData = (data.daily_trend || []).map(d => d.expenditures || 0);

            reportCharts.dailyTrend = new Chart(dailyCtx, {
                type: 'bar',
                data: {
                    labels: labels.length ? labels : ['No Data'],
                    datasets: [
                        {
                            label: 'Gross Revenue',
                            data: revData.length ? revData : [0],
                            backgroundColor: 'rgba(245, 158, 11, 0.78)',
                            borderColor: '#f59e0b',
                            borderWidth: 1,
                            borderRadius: 6
                        },
                        {
                            label: 'Gross Profit (After COGS)',
                            data: profitData.length ? profitData : [0],
                            backgroundColor: 'rgba(16, 185, 129, 0.78)',
                            borderColor: '#10b981',
                            borderWidth: 1,
                            borderRadius: 6
                        },
                        {
                            label: 'Operating Expenditures',
                            data: expData.length ? expData : [0],
                            type: 'line',
                            borderColor: '#f43f5e',
                            backgroundColor: 'rgba(244, 63, 94, 0.2)',
                            tension: 0.35,
                            fill: false
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11 } } }
                    },
                    scales: {
                        x: { grid: { color: gridColor } },
                        y: { grid: { color: gridColor }, beginAtZero: true }
                    }
                }
            });
        }

        // 2. Payment Method Doughnut Chart (Cash 60%, MoMo 35%, QR Pay 5%, etc.)
        const payCtx = document.getElementById('repPaymentChart')?.getContext('2d');
        if (payCtx) {
            if (reportCharts.paymentMix) reportCharts.paymentMix.destroy();
            const pList = (data.payment_breakdown || []).filter(p => p.count > 0 || ['Cash', 'MoMo', 'QR Pay'].includes(p.method));
            reportCharts.paymentMix = new Chart(payCtx, {
                type: 'doughnut',
                data: {
                    labels: pList.map(p => `${p.method} (${p.count})`),
                    datasets: [{
                        data: pList.map(p => p.amount),
                        backgroundColor: ['#10b981', '#facc15', '#06b6d4', '#f59e0b', '#8b5cf6'],
                        borderColor: sliceBorderColor,
                        borderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '64%',
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
                    }
                }
            });
        }

        // 3. Order Channel Polar/Doughnut Chart
        const typeCtx = document.getElementById('repOrderTypeChart')?.getContext('2d');
        if (typeCtx) {
            if (reportCharts.orderTypeMix) reportCharts.orderTypeMix.destroy();
            const tList = data.order_type_breakdown || [];
            reportCharts.orderTypeMix = new Chart(typeCtx, {
                type: 'doughnut',
                data: {
                    labels: tList.map(t => `${t.type} (${t.count} orders)`),
                    datasets: [{
                        data: tList.map(t => t.amount),
                        backgroundColor: ['#f59e0b', '#06b6d4', '#ec4899'],
                        borderColor: sliceBorderColor,
                        borderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '60%',
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } }
                    }
                }
            });
        }

        // 4. Category Revenue vs Profit Horizontal Bar Chart
        const catCtx = document.getElementById('repCategoryChart')?.getContext('2d');
        if (catCtx) {
            if (reportCharts.categoryMix) reportCharts.categoryMix.destroy();
            const cList = data.category_breakdown || [];
            reportCharts.categoryMix = new Chart(catCtx, {
                type: 'bar',
                data: {
                    labels: cList.length ? cList.map(c => c.category_name) : ['No Categories'],
                    datasets: [
                        {
                            label: 'Category Revenue',
                            data: cList.length ? cList.map(c => c.revenue) : [0],
                            backgroundColor: 'rgba(99, 102, 241, 0.8)',
                            borderRadius: 6
                        },
                        {
                            label: 'Category Net Profit',
                            data: cList.length ? cList.map(c => c.profit) : [0],
                            backgroundColor: 'rgba(16, 185, 129, 0.8)',
                            borderRadius: 6
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11 } } }
                    },
                    scales: {
                        x: { grid: { color: gridColor } },
                        y: { grid: { color: gridColor }, beginAtZero: true }
                    }
                }
            });
        }

        // 5. Hourly Store Foot Traffic Wave Chart (10:00 - 22:00)
        const ftHourCtx = document.getElementById('repFootTrafficHourlyChart')?.getContext('2d');
        if (ftHourCtx) {
            if (reportCharts.footTrafficHourly) reportCharts.footTrafficHourly.destroy();
            const activeHours = (data.hourly_trend || []).filter(h => h.hour >= 9 && h.hour <= 22);
            reportCharts.footTrafficHourly = new Chart(ftHourCtx, {
                type: 'bar',
                data: {
                    labels: activeHours.map(h => h.label),
                    datasets: [
                        {
                            label: 'Dine-In Guests',
                            data: activeHours.map(h => Number(h.dine_in_visitors || 0)),
                            backgroundColor: 'rgba(245, 158, 11, 0.82)',
                            borderRadius: 5
                        },
                        {
                            label: 'Takeaway Counter Walk-Ins',
                            data: activeHours.map(h => Number(h.takeaway_visitors || 0)),
                            backgroundColor: 'rgba(6, 182, 212, 0.82)',
                            borderRadius: 5
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11 } } }
                    },
                    scales: {
                        x: { stacked: true, grid: { color: gridColor } },
                        y: { stacked: true, grid: { color: gridColor }, beginAtZero: true }
                    }
                }
            });
        }

        // 6. Day-of-Week Average Foot Traffic Chart (Mon - Sun)
        const ftDowCtx = document.getElementById('repFootTrafficDowChart')?.getContext('2d');
        if (ftDowCtx) {
            if (reportCharts.footTrafficDow) reportCharts.footTrafficDow.destroy();
            const dowList = data.foot_traffic?.by_day_of_week || [];
            reportCharts.footTrafficDow = new Chart(ftDowCtx, {
                type: 'bar',
                data: {
                    labels: dowList.map(d => d.day_name.slice(0, 3)),
                    datasets: [
                        {
                            label: 'Avg Physical Visitors / Day',
                            data: dowList.map(d => Number(d.avg_daily_visitors || 0)),
                            backgroundColor: 'rgba(16, 185, 129, 0.82)',
                            borderRadius: 6
                        },
                        {
                            label: 'Avg Orders / Day',
                            data: dowList.map(d => Number(d.avg_daily_orders || 0)),
                            type: 'line',
                            borderColor: '#f59e0b',
                            backgroundColor: 'rgba(245, 158, 11, 0.25)',
                            tension: 0.35,
                            fill: false
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11 } } }
                    },
                    scales: {
                        x: { grid: { color: gridColor } },
                        y: { grid: { color: gridColor }, beginAtZero: true }
                    }
                }
            });
        }
    }

    function renderReportTables(data) {
        // 0. Foot Traffic Breakdown Table (By Branch & By Day of Week)
        const ftBody = document.getElementById('repFootTrafficTableBody');
        if (ftBody) {
            const branches = data.branch_performance || [];
            const dowRows = (data.foot_traffic?.by_day_of_week || []).filter(d => Number(d.orders_count || 0) > 0);
            if (branches.length === 0 && dowRows.length === 0) {
                ftBody.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-xs text-slate-500">No foot traffic records in selected range</td></tr>`;
            } else {
                const branchHtml = branches.map(b => `
                    <tr class="border-b border-white/5 bg-amber-500/[0.04] hover:bg-amber-500/[0.08]">
                        <td class="py-2 px-3.5 text-xs font-bold text-amber-300">
                            <i class="fa-solid fa-store mr-1.5"></i>${escapeHtml(b.branch_name || b.branch_code)}
                        </td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs font-semibold text-white">${Number(b.orders_count || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs font-extrabold text-amber-300">${Number(b.in_store_visitors || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-emerald-300">${Number(b.dine_in_visitors || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-cyan-300">${Number(b.takeaway_visitors || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs font-bold text-white">${Number(b.avg_daily_foot_traffic || 0).toLocaleString()} / day</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-slate-300">${Number(b.avg_party_size || 0).toFixed(1)} guests</td>
                        <td class="py-2 px-3.5 text-right font-mono-num text-xs font-bold text-emerald-400">${money(b.spend_per_visitor || 0)}</td>
                    </tr>
                `).join('');

                const dowHtml = dowRows.map(d => `
                    <tr class="border-b border-white/5 hover:bg-white/[0.02]">
                        <td class="py-2 px-3.5 text-xs font-semibold text-white">
                            <i class="fa-regular fa-calendar-check text-cyan-400 mr-1.5"></i>${escapeHtml(d.day_name)}
                        </td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-slate-300">${Number(d.orders_count || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs font-bold text-white">${Number(d.in_store_visitors || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-emerald-300">${Number(d.dine_in_visitors || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-cyan-300">${Number(d.takeaway_visitors || 0).toLocaleString()}</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs font-bold text-amber-300">${Number(d.avg_daily_visitors || 0).toLocaleString()} / day</td>
                        <td class="py-2 px-3.5 text-center font-mono-num text-xs text-slate-300">${Number(d.avg_party_size || 0).toFixed(1)} guests</td>
                        <td class="py-2 px-3.5 text-right font-mono-num text-xs font-semibold text-white">${money(d.spend_per_visitor || 0)}</td>
                    </tr>
                `).join('');

                ftBody.innerHTML = branchHtml + dowHtml;
            }
        }
        // 1. Top Selling Dishes Table
        const itemsBody = document.getElementById('repTopItemsTableBody');
        if (itemsBody) {
            const items = data.top_items || [];
            if (items.length === 0) {
                itemsBody.innerHTML = `<tr><td colspan="5" class="py-8 text-center text-xs text-slate-500">No item sales in selected range</td></tr>`;
            } else {
                itemsBody.innerHTML = items.map(it => {
                    const marginPct = it.revenue > 0 ? Math.round((it.profit / it.revenue) * 100) : 0;
                    return `
                        <tr class="border-b border-white/5 hover:bg-white/[0.02]">
                            <td class="py-2.5 px-3.5">
                                <div class="text-xs font-semibold text-white">${escapeHtml(it.item_name)}</div>
                                <div class="text-[10px] text-slate-400">${escapeHtml(it.category_name)}</div>
                            </td>
                            <td class="py-2.5 px-3.5 text-center font-mono-num text-xs font-bold text-amber-300">${it.qty_sold}</td>
                            <td class="py-2.5 px-3.5 text-right font-mono-num text-xs font-semibold text-white">${money(it.revenue)}</td>
                            <td class="py-2.5 px-3.5 text-right font-mono-num text-xs text-slate-400">${money(it.cost)}</td>
                            <td class="py-2.5 px-3.5 text-right font-mono-num text-xs font-bold text-emerald-400">
                                ${money(it.profit)} <span class="text-[10px] text-slate-400">(${marginPct}%)</span>
                            </td>
                        </tr>
                    `;
                }).join('');
            }
        }

        // 2. Staff Performance & Commissions Table
        const staffBody = document.getElementById('repStaffPerformanceBody');
        if (staffBody) {
            const staffList = data.staff_performance || [];
            if (staffList.length === 0) {
                staffBody.innerHTML = `<tr><td colspan="5" class="py-8 text-center text-xs text-slate-500">No personnel transactions in selected range</td></tr>`;
            } else {
                staffBody.innerHTML = staffList.map(st => `
                    <tr class="border-b border-white/5 hover:bg-white/[0.02]">
                        <td class="py-2.5 px-3.5">
                            <div class="text-xs font-semibold text-white">${escapeHtml(st.staff_name)}</div>
                            <div class="text-[10px] text-amber-400">${escapeHtml(st.role)} • ${st.commission_rate}% comm</div>
                        </td>
                        <td class="py-2.5 px-3.5 text-center font-mono-num text-xs font-bold text-white">${st.orders_count}</td>
                        <td class="py-2.5 px-3.5 text-right font-mono-num text-xs font-bold text-emerald-400">${money(st.gross_sales)}</td>
                        <td class="py-2.5 px-3.5 text-right font-mono-num text-xs text-indigo-300">${money(st.tips_collected)}</td>
                        <td class="py-2.5 px-3.5 text-right font-mono-num text-xs font-bold text-amber-300">${money(st.commission_earned)}</td>
                    </tr>
                `).join('');
            }
        }

        // 3. Detailed Transactions Table + Pagination + Grand Total Footer
        renderReportTransactionsPage();
    }

    function setReportPage(page) {
        if (!latestReportData) return;
        const txs = latestReportData.transactions || [];
        const pageSize = reportPageSize === 'all' ? Math.max(1, txs.length) : Number(reportPageSize || 100);
        const totalPages = Math.max(1, Math.ceil(txs.length / pageSize));
        reportPage = Math.max(1, Math.min(totalPages, Number(page) || 1));
        renderReportTransactionsPage();
    }

    function setReportPageSize(sizeVal) {
        reportPageSize = sizeVal === 'all' ? 'all' : (Number(sizeVal) || 100);
        reportPage = 1;
        renderReportTransactionsPage();
    }

    function renderReportTransactionsPage() {
        const data = latestReportData;
        if (!data) return;

        const txBody = document.getElementById('repTransactionsTableBody');
        const txFoot = document.getElementById('repTransactionsTableFoot');
        const badge = document.getElementById('repTransactionsCountBadge');
        const topPager = document.getElementById('repTopQuickPager');
        const bottomPager = document.getElementById('repPaginationBar');

        const allTxs = data.transactions || [];
        const totalCount = allTxs.length;
        const pageSize = reportPageSize === 'all' ? Math.max(1, totalCount) : Number(reportPageSize || 100);
        const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
        if (reportPage > totalPages) reportPage = totalPages;

        const startIdx = (reportPage - 1) * pageSize;
        const endIdx = reportPageSize === 'all' ? totalCount : Math.min(totalCount, startIdx + pageSize);
        const pageTxs = allTxs.slice(startIdx, endIdx);

        if (badge) {
            if (totalCount === 0) {
                badge.textContent = '0 matching transactions';
            } else if (reportPageSize === 'all' || totalCount <= pageSize) {
                badge.textContent = `Showing all ${totalCount.toLocaleString()} matching transaction${totalCount === 1 ? '' : 's'}`;
            } else {
                badge.textContent = `Showing ${(startIdx + 1).toLocaleString()}–${endIdx.toLocaleString()} of ${totalCount.toLocaleString()} transactions`;
            }
        }

        // Top quick Prev / Next pager
        if (topPager) {
            if (totalPages <= 1) {
                topPager.innerHTML = '';
            } else {
                topPager.innerHTML = `
                    <button type="button"
                            onclick="LiterosApp.setReportPage(${reportPage - 1})"
                            ${reportPage <= 1 ? 'disabled' : ''}
                            class="px-2.5 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 text-xs font-bold text-slate-200 transition">
                        <i class="fa-solid fa-chevron-left mr-1"></i>Prev
                    </button>
                    <span class="px-2 text-xs font-mono-num text-slate-300">
                        Page <strong class="text-amber-300">${reportPage}</strong> / ${totalPages}
                    </span>
                    <button type="button"
                            onclick="LiterosApp.setReportPage(${reportPage + 1})"
                            ${reportPage >= totalPages ? 'disabled' : ''}
                            class="px-2.5 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-slate-950 transition">
                        Next<i class="fa-solid fa-chevron-right ml-1"></i>
                    </button>
                `;
            }
        }

        if (txBody) {
            if (pageTxs.length === 0) {
                txBody.innerHTML = `<tr><td colspan="14" class="py-12 text-center text-xs text-slate-500">No transactions match your current filter criteria.</td></tr>`;
            } else {
                txBody.innerHTML = pageTxs.map(o => {
                    const isCancelled = o.status === 'Cancelled';
                    const statusStyle = {
                        Preparing: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                        Ready: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
                        Completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                        Cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    }[o.status] || 'bg-slate-800 text-slate-300';

                    const taxAndSvc = Number(o.tax_amount) + Number(o.service_charge);

                    return `
                        <tr class="border-b border-white/5 hover:bg-white/[0.02] transition ${isCancelled ? 'opacity-50 line-through' : ''}">
                            <td class="py-3 px-3.5 font-mono-num text-xs font-bold text-amber-400">${escapeHtml(o.order_number)}</td>
                            <td class="py-3 px-3.5 font-mono-num text-[11px] text-slate-300">${escapeHtml(o.created_at)}</td>
                            <td class="py-3 px-3.5 text-xs text-slate-300">${escapeHtml(o.branch_code || o.branch_name || '')}</td>
                            <td class="py-3 px-3.5">
                                <div class="text-xs font-semibold text-white">${escapeHtml(o.customer_name)}</div>
                                <div class="text-[10px] text-slate-400">${o.items_count || 0} items ${o.table_number ? `• ${escapeHtml(o.table_number)}` : ''}</div>
                            </td>
                            <td class="py-3 px-3.5 text-xs text-slate-300">${escapeHtml(o.order_type)}</td>
                            <td class="py-3 px-3.5 text-xs text-slate-300">${escapeHtml(o.staff_name || '')}</td>
                            <td class="py-3 px-3.5 text-xs">
                                <span class="px-2 py-0.5 rounded bg-slate-900 border border-white/10 text-slate-200 font-semibold">
                                    ${escapeHtml(o.payment_method)}
                                </span>
                                <span class="text-[10px] ml-1 ${o.payment_status === 'Paid' ? 'text-emerald-400' : 'text-rose-400'}">
                                    (${escapeHtml(o.payment_status)})
                                </span>
                            </td>
                            <td class="py-3 px-3.5">
                                <span class="px-2 py-0.5 rounded text-[10px] font-bold border ${statusStyle}">
                                    ${escapeHtml(o.status)}
                                </span>
                            </td>
                            <td class="py-3 px-3.5 text-right font-mono-num text-xs text-slate-200">${money(o.subtotal)}</td>
                            <td class="py-3 px-3.5 text-right font-mono-num text-xs text-rose-400">-${money(o.discount_amount)}</td>
                            <td class="py-3 px-3.5 text-right font-mono-num text-xs text-cyan-300">${money(taxAndSvc)}</td>
                            <td class="py-3 px-3.5 text-right font-mono-num text-xs text-indigo-300">${money(o.tip_amount)}</td>
                            <td class="py-3 px-3.5 text-right font-mono-num text-xs font-extrabold text-emerald-400">${money(o.total_amount)}</td>
                            <td class="py-3 px-3.5 text-right">
                                <button onclick="LiterosApp.viewReceipt(${o.id})"
                                        class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 text-xs transition"
                                        title="View Thermal Receipt">
                                    <i class="fa-solid fa-receipt"></i>
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
            }
        }

        if (txFoot && data.kpis) {
            const k = data.kpis;
            const validPageTxs = pageTxs.filter(t => t.status !== 'Cancelled');
            const pageSub = validPageTxs.reduce((s, t) => s + Number(t.subtotal), 0);
            const pageDisc = validPageTxs.reduce((s, t) => s + Number(t.discount_amount), 0);
            const pageTaxSvc = validPageTxs.reduce((s, t) => s + Number(t.tax_amount) + Number(t.service_charge), 0);
            const pageTips = validPageTxs.reduce((s, t) => s + Number(t.tip_amount), 0);
            const pageTot = validPageTxs.reduce((s, t) => s + Number(t.total_amount), 0);

            const pageRowHtml = totalPages > 1 ? `
                <tr class="border-b border-white/10 text-slate-300 font-bold bg-slate-900/70">
                    <td colspan="8" class="py-2.5 px-3.5 text-right uppercase tracking-wider text-[11px] text-slate-400">
                        PAGE ${reportPage} SUBTOTAL (${validPageTxs.length} Orders on this page):
                    </td>
                    <td class="py-2.5 px-3.5 text-right">${money(pageSub)}</td>
                    <td class="py-2.5 px-3.5 text-right text-rose-400">-${money(pageDisc)}</td>
                    <td class="py-2.5 px-3.5 text-right text-cyan-300">${money(pageTaxSvc)}</td>
                    <td class="py-2.5 px-3.5 text-right text-indigo-300">${money(pageTips)}</td>
                    <td class="py-2.5 px-3.5 text-right text-amber-300">${money(pageTot)}</td>
                    <td></td>
                </tr>
            ` : '';

            txFoot.innerHTML = `
                ${pageRowHtml}
                <tr>
                    <td colspan="8" class="py-3.5 px-3.5 text-right uppercase tracking-wider text-amber-400">
                        ALL-PAGES GRAND TOTAL (${k.valid_orders.toLocaleString()} Valid Orders / ${k.total_guests.toLocaleString()} Guests):
                    </td>
                    <td class="py-3.5 px-3.5 text-right text-slate-200">${money(k.net_subtotal + k.total_discounts)}</td>
                    <td class="py-3.5 px-3.5 text-right text-rose-400">-${money(k.total_discounts)}</td>
                    <td class="py-3.5 px-3.5 text-right text-cyan-300">${money(k.total_tax + k.total_service_charge)}</td>
                    <td class="py-3.5 px-3.5 text-right text-indigo-300">${money(k.total_tips)}</td>
                    <td class="py-3.5 px-3.5 text-right text-sm text-emerald-400">${money(k.gross_revenue)}</td>
                    <td></td>
                </tr>
            `;
        }

        // Bottom Interactive Pagination Bar
        if (bottomPager) {
            if (totalCount === 0) {
                bottomPager.innerHTML = `<div class="text-xs text-slate-500">No transactions to paginate.</div>`;
                return;
            }

            // Build numbered page buttons window around current reportPage
            const pageButtons = [];
            const maxVisible = 7;
            let startP = Math.max(1, reportPage - 3);
            let endP = Math.min(totalPages, startP + maxVisible - 1);
            if (endP - startP < maxVisible - 1) {
                startP = Math.max(1, endP - maxVisible + 1);
            }

            if (startP > 1) {
                pageButtons.push(`<button type="button" onclick="LiterosApp.setReportPage(1)" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 font-mono-num text-xs text-slate-300">1</button>`);
                if (startP > 2) {
                    pageButtons.push(`<span class="px-1 text-slate-500 text-xs">…</span>`);
                }
            }

            for (let p = startP; p <= endP; p++) {
                const isActive = p === reportPage;
                pageButtons.push(`
                    <button type="button"
                            onclick="LiterosApp.setReportPage(${p})"
                            class="px-3 py-1.5 rounded-lg font-mono-num text-xs font-bold transition ${
                                isActive
                                    ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                                    : 'bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300'
                            }">
                        ${p}
                    </button>
                `);
            }

            if (endP < totalPages) {
                if (endP < totalPages - 1) {
                    pageButtons.push(`<span class="px-1 text-slate-500 text-xs">…</span>`);
                }
                pageButtons.push(`<button type="button" onclick="LiterosApp.setReportPage(${totalPages})" class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 font-mono-num text-xs text-slate-300">${totalPages}</button>`);
            }

            bottomPager.innerHTML = `
                <div class="text-xs text-slate-400">
                    Showing <strong class="text-white font-mono-num">${(startIdx + 1).toLocaleString()}</strong> to <strong class="text-white font-mono-num">${endIdx.toLocaleString()}</strong> of <strong class="text-amber-300 font-mono-num">${totalCount.toLocaleString()}</strong> matching orders
                    <span class="text-slate-500 ml-1">(Page ${reportPage} of ${totalPages})</span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                    <button type="button"
                            onclick="LiterosApp.setReportPage(1)"
                            ${reportPage <= 1 ? 'disabled' : ''}
                            class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 text-xs font-semibold text-slate-300">
                        « First
                    </button>
                    <button type="button"
                            onclick="LiterosApp.setReportPage(${reportPage - 1})"
                            ${reportPage <= 1 ? 'disabled' : ''}
                            class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 text-xs font-bold text-slate-200">
                        <i class="fa-solid fa-chevron-left mr-1"></i>Previous
                    </button>
                    ${pageButtons.join('')}
                    <button type="button"
                            onclick="LiterosApp.setReportPage(${reportPage + 1})"
                            ${reportPage >= totalPages ? 'disabled' : ''}
                            class="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-extrabold text-slate-950">
                        Next<i class="fa-solid fa-chevron-right ml-1"></i>
                    </button>
                    <button type="button"
                            onclick="LiterosApp.setReportPage(${totalPages})"
                            ${reportPage >= totalPages ? 'disabled' : ''}
                            class="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 text-xs font-semibold text-slate-300">
                        Last »
                    </button>
                </div>
            `;
        }
    }

    let reportExportFormat = 'excel';

    function openReportExportModal(defaultFormat = 'excel') {
        if (!latestReportData || !Array.isArray(latestReportData.transactions)) {
            toast('Please run the report first', 'warning');
            return;
        }
        setReportExportFormat(defaultFormat);
        toggleExportLedgerColumnOptions();
        openModal('reportExportModal');
    }

    function setReportExportFormat(fmt) {
        reportExportFormat = ['excel', 'pdf', 'csv'].includes(fmt) ? fmt : 'excel';
        document.querySelectorAll('.rep-exp-fmt-btn').forEach(btn => {
            const active = btn.dataset.fmt === reportExportFormat;
            btn.className = `rep-exp-fmt-btn py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                active
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                    : 'border-white/10 bg-slate-900 text-slate-300 hover:text-white'
            }`;
        });
    }

    function toggleAllExportTables(checked) {
        document.querySelectorAll('input[name="exportTables"]').forEach(chk => {
            chk.checked = Boolean(checked);
        });
        toggleExportLedgerColumnOptions();
    }

    function toggleExportLedgerColumnOptions() {
        const txChk = document.getElementById('expTableTransactionsChk');
        const colBox = document.getElementById('exportLedgerColumnOptions');
        if (colBox && txChk) {
            colBox.classList.toggle('hidden', !txChk.checked);
        }
    }

    function getSelectedExportOptions() {
        const tables = [];
        document.querySelectorAll('input[name="exportTables"]:checked').forEach(chk => {
            tables.push(chk.value);
        });
        const includeCustomer = document.getElementById('expColCustomer')?.checked !== false;
        const includePersonnel = document.getElementById('expColPersonnel')?.checked !== false;
        const includeNda = document.getElementById('expIncludeNdaCover')?.checked !== false;
        const buyerName = (document.getElementById('expBuyerRecipientName')?.value || '').trim();
        return { tables, includeCustomer, includePersonnel, includeNda, buyerName };
    }

    function getNdaLetterDetails(buyerNameInput = '') {
        const comp = state.company || {};
        const compName = comp.name || 'Shakes and Dessert';
        const ownerName = comp.owner_name || 'Hajia Rabi Adam';
        const address = comp.address || 'Ayeduasi Market, Sawaba Junction & Dichemso, Kumasi, Ghana';
        const phone = comp.phone || '054 661 3197 / 050 064 9477';
        const email = comp.email || 'hajia.rabi@shakesanddessertgh.com';
        const fromDate = document.getElementById('repFromDate')?.value || '2023-01-01';
        const toDate = document.getElementById('repToDate')?.value || '2026-11-14';
        const recipient = (buyerNameInput || document.getElementById('expBuyerRecipientName')?.value || '').trim()
            || 'Prospective Buyer / Authorized M&A Due Diligence Recipient';
        const issueDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
        const docRef = `SD-NDA-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;

        const clauses = [
            ['1. Purpose & Scope of Confidential Disclosure',
             `The attached yearly and historical financial reports (${fromDate} to ${toDate}), covering all three Kumasi branches of ${compName} — Ayeduasi Market Branch (KSI-AYI), Sawaba Junction Branch (KSI-SAW), and Dichemso Branch (KSI-DEC) — including gross revenue, dish-level sales & COGS profit margins, operating expenditures, treasury coffers, staff records, and customer transaction ledgers ("Confidential Information"), are disclosed strictly and exclusively for evaluating a potential acquisition or investment in ${compName}.`],
            ['2. Strict Non-Disclosure & Access Restriction',
             'The Recipient agrees to hold all attached reports and financial figures in the strictest confidence. Access shall be restricted solely to the Prospective Buyer and its directly authorized legal or financial advisors who are bound by professional obligations of confidentiality. No part of these documents may be shared with third parties, competitors, unauthorized staff, or the general public.'],
            ['3. Absolute Prohibition on Social Media, Online & Electronic Leaks',
             'The Recipient is STRICTLY PROHIBITED from uploading, posting, screenshotting, forwarding, publishing, or discussing any part of these sales reports, branch revenues, pricing/cost margins, or company documents on any social media platform (including WhatsApp, TikTok, Instagram, Facebook, X/Twitter, Snapchat, YouTube, Telegram, blogs, or websites) or public/cloud forums, whether during or after acquisition discussions.'],
            ['4. Non-Use, Non-Circumvention & Staff/Supplier Protection',
             `The Recipient shall not use any disclosed sales data, recipes, menu cost structures, supplier relationships, or personnel records to compete with, undercut, solicit staff from, or commercially disadvantage ${compName} or any of its branches.`],
            ['5. Return or Certified Destruction of Records',
             `If acquisition discussions conclude without a definitive purchase agreement, or upon written request by ${ownerName}, the Recipient must immediately delete, destroy, or return all digital and printed copies (including PDF, Excel, CSV, and email attachments) of these reports within forty-eight (48) hours and confirm destruction in writing.`],
            ['6. Legal Remedies & Governing Law (Republic of Ghana)',
             `Any unauthorized leak, online publication, or breach of this Confidentiality & Non-Disclosure Notice will cause immediate and irreparable commercial harm to ${compName}, entitling the Company and its Owner to immediate injunctive relief, full financial damages, and legal prosecution under the laws of the Republic of Ghana.`]
        ];

        return {
            compName,
            ownerName,
            address,
            phone,
            email,
            fromDate,
            toDate,
            recipient,
            issueDate,
            docRef,
            clauses
        };
    }

    function renderNdaCoverPageOnJsPdf(doc, buyerNameInput = '', isLandscape = false) {
        const nda = getNdaLetterDetails(buyerNameInput);
        const pageW = doc.internal.pageSize.getWidth();
        const margin = 36;
        const contentW = pageW - margin * 2;

        // Top Header Banner
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageW, 76, 'F');
        doc.setFillColor(245, 158, 11);
        doc.rect(0, 76, pageW, 3.5, 'F');

        doc.setTextColor(248, 250, 252);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15);
        doc.text(`${nda.compName.toUpperCase()} — CONFIDENTIALITY & NON-DISCLOSURE COVER LETTER (NDA)`, margin, 26);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(251, 191, 36);
        doc.text(`M&A Due Diligence Financial Disclosure  |  Branches: Ayeduasi Market • Sawaba Junction • Dichemso (Kumasi, Ghana)`, margin, 44);

        doc.setTextColor(203, 213, 225);
        doc.setFontSize(8.2);
        doc.text(`Ref: ${nda.docRef}  |  Date: ${nda.issueDate}  |  Owner: ${nda.ownerName}  |  Contact: ${nda.phone} / ${nda.email}`, margin, 61);

        // Red Confidential Warning Ribbon
        let y = 92;
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(225, 29, 72);
        doc.roundedRect(margin, y, contentW, 30, 4, 4, 'FD');
        doc.setTextColor(190, 18, 60);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.text('STRICTLY PRIVATE & CONFIDENTIAL — DO NOT FORWARD, SCREENSHOT, OR PUBLISH ON SOCIAL MEDIA / ONLINE', margin + 10, y + 13);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(136, 19, 55);
        doc.text(`Recipient: ${nda.recipient}   |   Covered Financial Reports Period: ${nda.fromDate} to ${nda.toDate} (All 3 Kumasi Branches)`, margin + 10, y + 24);

        y += 42;
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text('RE: MANDATORY NON-DISCLOSURE & CONFIDENTIALITY UNDERTAKING FOR COMPANY ACQUISITION DUE DILIGENCE', margin, y);

        y += 13;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.3);
        doc.setTextColor(51, 65, 85);
        const intro = `Dear ${nda.recipient}, enclosed with this letter are the official historical and yearly sales, expenditure, and operational financial reports of ${nda.compName} across all three branches (Ayeduasi Market, Sawaba Junction, and Dichemso). By opening, viewing, retaining, or evaluating these documents, you unconditionally agree to the following legally binding confidentiality and non-disclosure obligations:`;
        const introLines = doc.splitTextToSize(intro, contentW);
        doc.text(introLines, margin, y);
        y += introLines.length * 10.5 + 4;

        // Clauses Table via autoTable for crisp layout on both Portrait & Landscape
        doc.autoTable({
            startY: y,
            margin: { left: margin, right: margin },
            theme: 'grid',
            headStyles: { fillColor: [30, 41, 59], textColor: [248, 250, 252], fontSize: 8.2, fontStyle: 'bold', cellPadding: 4.5 },
            bodyStyles: { fontSize: isLandscape ? 7.6 : 8.1, textColor: [15, 23, 42], cellPadding: isLandscape ? 4 : 5.5, valign: 'top' },
            columnStyles: {
                0: { cellWidth: isLandscape ? 195 : 145, fontStyle: 'bold', fillColor: [248, 250, 252] },
                1: { cellWidth: 'auto' }
            },
            head: [['Confidentiality Clause', 'Binding Obligation & Restriction']],
            body: nda.clauses
        });

        let sigY = doc.lastAutoTable.finalY + (isLandscape ? 14 : 22);
        doc.setTextColor(15, 23, 42);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.text('ACKNOWLEDGMENT & EXECUTION BY DISCLOSING OWNER AND PROSPECTIVE BUYER / RECIPIENT:', margin, sigY);

        sigY += 8;
        doc.autoTable({
            startY: sigY,
            margin: { left: margin, right: margin },
            theme: 'grid',
            headStyles: { fillColor: [180, 83, 9], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 4 },
            bodyStyles: { fontSize: 7.8, textColor: [15, 23, 42], cellPadding: isLandscape ? 4 : 5.5 },
            head: [[`For & On Behalf of Disclosing Company (${nda.compName})`, 'Accepted & Agreed by Prospective Buyer / Recipient']],
            body: [
                [`Authorized Discloser: ${nda.ownerName} (Executive Owner)`, `Recipient / Buyer Name: ${nda.recipient}`],
                [`Branches Covered: Ayeduasi Market • Sawaba Junction • Dichemso`, 'Authorized Signatory & Title: _______________________________'],
                [`Signature: Signed Electronically (${nda.ownerName})   Date: ${nda.issueDate}`, 'Signature & Company Stamp: ___________________  Date: ___________']
            ]
        });
    }

    function exportStandaloneNdaPdf() {
        const JsPdfCtor = window.jspdf?.jsPDF;
        if (!JsPdfCtor) {
            toast('PDF library unavailable offline — please check your connection', 'warning');
            return;
        }
        const buyerName = (document.getElementById('expBuyerRecipientName')?.value || '').trim();
        const doc = new JsPdfCtor({ orientation: 'portrait', unit: 'pt', format: 'a4' });
        renderNdaCoverPageOnJsPdf(doc, buyerName, false);

        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(190, 18, 60);
        doc.text('STRICTLY CONFIDENTIAL — SUBJECT TO NDA • DO NOT DISTRIBUTE OR POST ON SOCIAL MEDIA', 36, pageH - 18);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text('Page 1 of 1', pageW - 36, pageH - 18, { align: 'right' });

        const compName = state.company?.name || 'Shakes and Dessert';
        const slug = compName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'shakes_and_dessert';
        doc.save(`${slug}_NDA_confidentiality_cover_letter_${new Date().toISOString().slice(0, 10)}.pdf`);
        toast('Downloaded M&A Confidentiality & NDA Cover Letter (PDF)');
    }

    function buildReportExportDatasets(opts, currencyFmtFn) {
        const selected = new Set(opts?.tables || ['kpis', 'branches', 'payments', 'items', 'staff', 'expenditures', 'transactions']);
        const includeCustomer = opts?.includeCustomer !== false;
        const includePersonnel = opts?.includePersonnel !== false;
        const includeNda = opts?.includeNda !== false;

        const k = latestReportData.kpis || {};
        const fmt = currencyFmtFn || ((v) => Number(v || 0).toFixed(2));
        const datasets = [];

        if (includeNda && opts?.forTabular) {
            const nda = getNdaLetterDetails(opts?.buyerName || '');
            datasets.push({
                key: 'nda_cover',
                title: `${nda.compName} — Strictly Confidential M&A Non-Disclosure Notice (NDA)`,
                sheetName: 'NDA & Confidentiality',
                headColor: [190, 18, 60],
                head: ['Clause / Section', 'Binding Confidentiality & Non-Disclosure Terms'],
                rows: [
                    ['Document Reference', `${nda.docRef} (Issued: ${nda.issueDate})`],
                    ['Disclosing Company', `${nda.compName} — Owner: ${nda.ownerName} (${nda.address})`],
                    ['Covered Branches', 'All 3 Branches: Ayeduasi Market (KSI-AYI), Sawaba Junction (KSI-SAW), and Dichemso (KSI-DEC)'],
                    ['Prospective Buyer / Recipient', nda.recipient],
                    ['Covered Financial Period', `${nda.fromDate} to ${nda.toDate}`],
                    ['Strict Social Media Warning', 'STRICTLY CONFIDENTIAL: Do NOT upload, screenshot, forward, or publish any part of this report on social media or online.'],
                    ...nda.clauses
                ]
            });
        }

        if (selected.has('kpis')) {
            datasets.push({
                key: 'kpis',
                title: 'Executive Financial Summary',
                sheetName: 'Executive KPIs',
                headColor: [30, 41, 59],
                head: ['Metric', 'Value', 'Metric', 'Value'],
                rows: [
                    ['Gross Revenue', fmt(k.gross_revenue), 'Net Operating Profit', `${fmt(k.net_operating_profit ?? k.gross_profit)} (${k.net_operating_margin_pct ?? 0}% Margin)`],
                    ['Gross Profit (After COGS)', `${fmt(k.gross_profit)} (${k.gross_margin_pct ?? 0}% Margin)`, 'Total Operating Expenditures', `${fmt(k.total_expenditures)} (${k.expenditures_count || 0} vouchers)`],
                    ['Total Dish COGS', fmt(k.total_cogs), 'Valid / Cancelled Orders', `${Number(k.valid_orders || 0).toLocaleString()} valid / ${Number(k.cancelled_orders || 0).toLocaleString()} cancelled`],
                    ['Average Order Value (AOV)', fmt(k.avg_order_value), 'Average Daily Revenue', `${fmt(k.avg_daily_revenue)} (${k.active_days_count || 0} active days)`],
                    ['Settled (Paid) Revenue', fmt(k.paid_amount), 'Unpaid / Open Tab', fmt(k.unpaid_amount)],
                ]
            });
        }

        if (selected.has('branches')) {
            const branches = latestReportData.branch_performance || [];
            if (branches.length > 0) {
                datasets.push({
                    key: 'branches',
                    title: 'Branch Performance & Foot Traffic Summary',
                    sheetName: 'Branch Summary',
                    headColor: [180, 83, 9],
                    head: ['Branch', 'Orders', 'Physical Visitors', 'Avg Visitors/Day', 'Gross Revenue', 'Expenditures', 'Share %'],
                    rows: branches.map(b => {
                        const rev = Number(b.gross_revenue || 0);
                        const share = k.gross_revenue > 0 ? ((rev / k.gross_revenue) * 100).toFixed(1) + '%' : '0.0%';
                        return [
                            b.branch_name || b.branch_code || 'Branch',
                            Number(b.orders_count || 0),
                            Number(b.in_store_visitors || 0),
                            Number(b.avg_daily_foot_traffic || 0),
                            fmt(rev),
                            fmt(b.expenditures || 0),
                            share
                        ];
                    })
                });
            }
        }

        if (selected.has('foot_traffic')) {
            const ft = latestReportData.foot_traffic || {};
            const dowRows = (ft.by_day_of_week || []).filter(d => Number(d.orders_count || 0) > 0);
            if (dowRows.length > 0) {
                datasets.push({
                    key: 'foot_traffic',
                    title: `Store Foot Traffic & Visitor Flow (Peak Hour: ${ft.peak_hour_label || '18:00-19:00'} • Busiest Day: ${ft.peak_dow_name || 'Sunday'})`,
                    sheetName: 'Foot Traffic Flow',
                    headColor: [14, 116, 144],
                    head: ['Day of Week', 'Active Days', 'Orders', 'Physical Visitors', 'Dine-In Guests', 'Takeaway Walk-Ins', 'Avg Visitors/Day', 'Avg Party Size', 'Spend/Visitor'],
                    rows: dowRows.map(d => [
                        d.day_name,
                        Number(d.active_days || 0),
                        Number(d.orders_count || 0),
                        Number(d.in_store_visitors || 0),
                        Number(d.dine_in_visitors || 0),
                        Number(d.takeaway_visitors || 0),
                        Number(d.avg_daily_visitors || 0),
                        Number(d.avg_party_size || 0).toFixed(1),
                        fmt(d.spend_per_visitor || 0)
                    ])
                });
            }
        }

        if (selected.has('payments')) {
            const payRows = (latestReportData.payment_breakdown || []).filter(p => Number(p.count || 0) > 0 || Number(p.amount || 0) > 0);
            const chanRows = (latestReportData.order_type_breakdown || []).filter(c => Number(c.count || 0) > 0 || Number(c.amount || 0) > 0);
            if (payRows.length > 0) {
                datasets.push({
                    key: 'payments',
                    title: 'Payment Tender Breakdown',
                    sheetName: 'Payment Tenders',
                    headColor: [15, 23, 42],
                    head: ['Payment Method', 'Transactions', 'Total Collected', 'Share %'],
                    rows: payRows.map(p => {
                        const amt = Number(p.amount || 0);
                        const share = k.gross_revenue > 0 ? ((amt / k.gross_revenue) * 100).toFixed(1) + '%' : '0.0%';
                        return [p.method, Number(p.count || 0), fmt(amt), share];
                    })
                });
            }
            if (chanRows.length > 0) {
                datasets.push({
                    key: 'channels',
                    title: 'Order Channel Breakdown',
                    sheetName: 'Order Channels',
                    headColor: [14, 116, 144],
                    head: ['Channel', 'Orders', 'Guests', 'Total Revenue'],
                    rows: chanRows.map(c => [c.type, Number(c.count || 0), Number(c.guests || 0), fmt(c.amount || 0)])
                });
            }
        }

        if (selected.has('items')) {
            const items = latestReportData.top_items || [];
            if (items.length > 0) {
                datasets.push({
                    key: 'items',
                    title: 'Item-Level Sales & Profit Breakdown',
                    sheetName: 'Menu Items Profit',
                    headColor: [4, 120, 87],
                    head: ['#', 'Menu Item', 'Category', 'Units Sold', 'Revenue', 'COGS Cost', 'Net Profit'],
                    rows: items.map((it, idx) => [
                        idx + 1,
                        it.item_name,
                        it.category_name || 'General',
                        Number(it.qty_sold ?? it.qty ?? 0),
                        fmt(it.revenue || 0),
                        fmt(it.cost ?? it.cogs ?? 0),
                        fmt(it.profit || 0),
                    ])
                });
            }
        }

        if (selected.has('staff')) {
            const staffRows = latestReportData.staff_performance || [];
            if (staffRows.length > 0) {
                datasets.push({
                    key: 'staff',
                    title: 'Sales Personnel & Commission Audit',
                    sheetName: 'Sales Personnel',
                    headColor: [67, 56, 202],
                    head: ['Personnel', 'Role', 'Orders', 'Gross Sales', 'Tips Collected', 'Commission Earned'],
                    rows: staffRows.map(st => [
                        st.staff_name,
                        st.role,
                        Number(st.orders_count || 0),
                        fmt(st.gross_sales || 0),
                        fmt(st.tips_collected || 0),
                        fmt(st.commission_earned || 0),
                    ])
                });
            }
        }

        if (selected.has('expenditures')) {
            const expBreakdown = latestReportData.expenditure_breakdown || [];
            if (expBreakdown.length > 0) {
                datasets.push({
                    key: 'expenditures_summary',
                    title: 'Operating Expenditures by Category',
                    sheetName: 'Expense Categories',
                    headColor: [190, 18, 60],
                    head: ['Expense Category', 'Vouchers', 'Total Amount'],
                    rows: expBreakdown.map(ex => [ex.category, Number(ex.count || 0), fmt(ex.amount || 0)])
                });
            }
            const expRows = latestReportData.expenditures || [];
            if (expRows.length > 0) {
                datasets.push({
                    key: 'expenditures',
                    title: `Operating Expenditure Vouchers (${expRows.length.toLocaleString()} Records)`,
                    sheetName: 'Expenditure Vouchers',
                    headColor: [159, 18, 57],
                    head: ['Ref #', 'Date', 'Branch', 'Category', 'Title', 'Method', 'Amount'],
                    rows: expRows.map(ex => [
                        ex.reference_no,
                        ex.expense_date,
                        ex.branch_code || ex.branch_name || '',
                        ex.category || '',
                        ex.title || '',
                        ex.payment_method || '',
                        fmt(ex.amount || 0),
                    ])
                });
            }
        }

        if (selected.has('transactions')) {
            const txList = latestReportData.transactions || [];
            const txHead = ['Order #', 'Date & Time', 'Branch'];
            if (includeCustomer) txHead.push('Customer');
            txHead.push('Channel');
            if (includePersonnel) txHead.push('Personnel');
            txHead.push('Tender', 'Status', 'Items', 'COGS', 'Gross Profit', 'Total');

            const txRows = txList.map(o => {
                const row = [o.order_number, o.created_at, o.branch_code || o.branch_name || ''];
                if (includeCustomer) row.push(o.customer_name || 'Walk-in');
                row.push(o.order_type || '');
                if (includePersonnel) row.push(o.staff_name || '');
                row.push(
                    o.payment_method || '',
                    `${o.status || ''}/${o.payment_status || ''}`,
                    Number(o.items_count || 0),
                    fmt(o.order_cogs || 0),
                    fmt(o.gross_profit || 0),
                    fmt(o.total_amount || 0)
                );
                return row;
            });

            datasets.push({
                key: 'transactions',
                title: `Detailed Sales Orders & Transactions Ledger (${txList.length.toLocaleString()} Records)`,
                sheetName: 'Transactions Ledger',
                headColor: [15, 23, 42],
                head: txHead,
                rows: txRows,
                addPageBefore: true,
                compact: true,
            });
        }

        return datasets;
    }

    function submitReportExport(e) {
        if (e) e.preventDefault();
        const opts = getSelectedExportOptions();
        if (opts.tables.length === 0) {
            toast('Please select at least one table to export.', 'warning');
            return;
        }
        closeModal('reportExportModal');
        if (reportExportFormat === 'pdf') {
            exportFullReportPdf(opts);
        } else if (reportExportFormat === 'csv') {
            exportFullReportCsv(opts);
        } else {
            exportFullReportExcel(opts);
        }
    }

    function exportFullReportExcel(opts = null) {
        if (!latestReportData || !Array.isArray(latestReportData.transactions)) {
            toast('Please run the report first', 'warning');
            return;
        }
        const resolvedOpts = opts || getSelectedExportOptions();
        if (!window.XLSX) {
            toast('Excel library unavailable offline — exporting selected tables as CSV instead', 'warning');
            exportFullReportCsv(resolvedOpts);
            return;
        }

        const datasets = buildReportExportDatasets({ ...resolvedOpts, forTabular: true }, (v) => Number(Number(v || 0).toFixed(2)));
        if (datasets.length === 0) {
            toast('No data available for the selected tables.', 'warning');
            return;
        }

        const wb = XLSX.utils.book_new();
        datasets.forEach(ds => {
            const aoa = [ds.head, ...ds.rows];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            ws['!cols'] = ds.head.map((h, colIdx) => {
                let maxLen = String(h).length;
                for (let r = 0; r < Math.min(ds.rows.length, 200); r++) {
                    const cellLen = String(ds.rows[r][colIdx] ?? '').length;
                    if (cellLen > maxLen) maxLen = cellLen;
                }
                return { wch: Math.min(44, Math.max(11, maxLen + 3)) };
            });
            const safeSheet = ds.sheetName.replace(/[\\/*?:[\]]/g, '').slice(0, 31);
            XLSX.utils.book_append_sheet(wb, ws, safeSheet);
        });

        const compName = state.company?.name || 'Shakes and Dessert';
        const slug = compName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'literos';
        XLSX.writeFile(wb, `${slug}_financial_report_${new Date().toISOString().slice(0, 10)}.xlsx`);
        toast(`Exported ${datasets.length} selected table${datasets.length === 1 ? '' : 's'} to Excel (.xlsx)`);
    }

    function exportFullReportCsv(opts = null) {
        if (!latestReportData || !Array.isArray(latestReportData.transactions)) {
            toast('Please run the report first', 'warning');
            return;
        }
        const resolvedOpts = opts || getSelectedExportOptions();
        const datasets = buildReportExportDatasets({ ...resolvedOpts, forTabular: true }, (v) => Number(v || 0).toFixed(2));
        if (datasets.length === 0) {
            toast('No data available for the selected tables.', 'warning');
            return;
        }

        const csvCell = (val) => {
            const s = String(val ?? '');
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };

        const blocks = datasets.map(ds => {
            const lines = [];
            if (datasets.length > 1) {
                lines.push(csvCell(`=== ${ds.title} ===`));
            }
            lines.push(ds.head.map(csvCell).join(','));
            ds.rows.forEach(r => lines.push(r.map(csvCell).join(',')));
            return lines.join('\n');
        });

        const csv = blocks.join('\n\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        const compName = state.company?.name || 'Shakes and Dessert';
        const slug = compName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'literos';
        link.download = `${slug}_financial_report_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        toast(`Exported ${datasets.length} selected table${datasets.length === 1 ? '' : 's'} to CSV`);
    }

    function exportFullReportPdf(opts = null) {
        if (!latestReportData || !Array.isArray(latestReportData.transactions)) {
            toast('Please run the report first', 'warning');
            return;
        }

        const JsPdfCtor = window.jspdf?.jsPDF;
        if (!JsPdfCtor) {
            toast('PDF library unavailable offline — opening Print / Save as PDF instead', 'warning');
            window.print();
            return;
        }

        const resolvedOpts = opts || getSelectedExportOptions();
        const comp = state.company || {};
        const compName = comp.name || 'Shakes and Dessert';
        const currencyLabel = (comp.currency_code || 'GHS').trim() || 'GHS';
        const fmtMoney = (val) => `${currencyLabel} ${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        const datasets = buildReportExportDatasets(resolvedOpts, fmtMoney);
        if (datasets.length === 0) {
            toast('No data available for the selected tables.', 'warning');
            return;
        }

        const btn = document.getElementById('btnExportReportPdf');
        const prevBtnHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>Generating PDF...';
        }

        setTimeout(() => {
            try {
                const doc = new JsPdfCtor({ orientation: 'landscape', unit: 'pt', format: 'a4' });
                const pageW = doc.internal.pageSize.getWidth();
                const pageH = doc.internal.pageSize.getHeight();
                const margin = 32;
                const k = latestReportData.kpis || {};

                const fromDate = document.getElementById('repFromDate')?.value || 'All Start';
                const toDate = document.getElementById('repToDate')?.value || 'Present';
                const branchSelect = document.getElementById('repBranchSelect');
                const branchLabel = branchSelect?.selectedOptions?.[0]?.textContent || 'All Branches';
                const channelVal = document.getElementById('repOrderType')?.value || 'all';
                const payVal = document.getElementById('repPaymentMethod')?.value || 'all';

                if (resolvedOpts.includeNda !== false) {
                    renderNdaCoverPageOnJsPdf(doc, resolvedOpts.buyerName || '', true);
                    doc.addPage();
                }

                // Branded Header Banner
                doc.setFillColor(15, 23, 42);
                doc.rect(0, 0, pageW, 74, 'F');
                doc.setFillColor(245, 158, 11);
                doc.rect(0, 74, pageW, 3, 'F');

                doc.setTextColor(248, 250, 252);
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(16);
                doc.text(`${compName} - Executive Financial & BI Report`, margin, 28);

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(9.5);
                doc.setTextColor(251, 191, 36);
                doc.text(`${comp.city || 'Kumasi, Ghana'}  |  Owner: ${comp.owner_name || 'Hajia Rabi Adam'}  |  Generated: ${new Date().toLocaleString()}`, margin, 45);

                doc.setTextColor(203, 213, 225);
                doc.setFontSize(8.5);
                doc.text(`Period: ${fromDate} to ${toDate}  |  Branch: ${branchLabel}  |  Channel: ${channelVal}  |  Tender: ${payVal}  |  Tables: ${datasets.length}`, margin, 61);

                let cursorY = 96;

                datasets.forEach((ds, idx) => {
                    if ((ds.addPageBefore && idx > 0) || cursorY > pageH - 95) {
                        doc.addPage();
                        cursorY = 36;
                    }

                    doc.setTextColor(15, 23, 42);
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(11);
                    doc.text(`${idx + 1}. ${ds.title}`, margin, cursorY);

                    doc.autoTable({
                        startY: cursorY + 8,
                        margin: { left: margin, right: margin, bottom: 34 },
                        theme: ds.compact || ds.key === 'kpis' ? 'grid' : 'striped',
                        headStyles: { fillColor: ds.headColor || [15, 23, 42], textColor: [248, 250, 252], fontSize: ds.compact ? 7.5 : 8.5, fontStyle: 'bold' },
                        bodyStyles: { fontSize: ds.compact ? 7.2 : 8.2, textColor: [15, 23, 42], cellPadding: ds.compact ? 3.5 : 4.5 },
                        alternateRowStyles: { fillColor: [248, 250, 252] },
                        head: [ds.head],
                        body: ds.rows,
                    });

                    cursorY = doc.lastAutoTable.finalY + 18;
                });

                // Page Footer Numbering & Confidentiality Stamp
                const pageCount = doc.internal.getNumberOfPages();
                for (let p = 1; p <= pageCount; p++) {
                    doc.setPage(p);
                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(7.5);
                    doc.setTextColor(190, 18, 60);
                    doc.text(`${compName} | STRICTLY CONFIDENTIAL — SUBJECT TO NDA • DO NOT DISTRIBUTE OR POST ONLINE`, margin, pageH - 16);
                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(8);
                    doc.setTextColor(100, 116, 139);
                    doc.text(`Page ${p} of ${pageCount}`, pageW - margin, pageH - 16, { align: 'right' });
                }

                const slug = compName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'literos';
                doc.save(`${slug}_financial_report_${new Date().toISOString().slice(0, 10)}.pdf`);
                toast(`Exported ${datasets.length} selected table${datasets.length === 1 ? '' : 's'} to PDF`);
            } catch (err) {
                toast(`PDF export error: ${err.message}`, 'error');
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = prevBtnHtml;
                }
            }
        }, 25);
    }

    // =========================================================================
    // MODALS, CLOCK & KEYBOARD SHORTCUTS
    // =========================================================================
    function openModal(id) {
        document.getElementById(id)?.classList.remove('hidden');
    }

    function closeModal(id) {
        document.getElementById(id)?.classList.add('hidden');
    }

    function setupClock() {
        const el = document.getElementById('liveClockDisplay');
        const tick = () => {
            if (!el) return;
            const now = new Date();
            el.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        };
        tick();
        setInterval(tick, 1000);
    }

    function setupKeyboardShortcuts() {
        window.addEventListener('keydown', e => {
            if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
                e.preventDefault();
                document.getElementById('posSearchInput')?.focus();
            }
            if (e.key === 'Escape') {
                ['modifierModal', 'checkoutModal', 'receiptModal', 'menuItemModal', 'categoryModal', 'staffModal', 'branchModal', 'tableModal', 'pinModal', 'expenditureModal', 'cofferModal', 'reportExportModal']
                    .forEach(id => closeModal(id));
            }
        });
    }

    return {
        init,
        toggleTheme,
        switchTab,
        switchBranch,
        setPosCategory,
        setPosSearch,
        handleDishClick,
        openModifierModal,
        toggleModifierOption,
        confirmModifierModal,
        updateCartQty,
        clearCart,
        setOrderType,
        setDiscountPercent,
        setQuickTip,
        openCheckoutModal,
        updateTenderedCalculation,
        selectPaymentMethod,
        submitOrder,
        updateOrderStatus,
        setFloorZone,
        openPosForTable,
        changeTableStatus,
        openNewTableModal,
        editTable,
        submitNewTable,
        quickSettleOrder,
        viewReceipt,
        exportSalesCsv,
        openNewExpenditureModal,
        handleExpenditureCategoryChange,
        editExpenditure,
        submitExpenditureForm,
        deleteExpenditure,
        exportExpendituresCsv,
        setExpenditureSearch: (q) => { state.expSearch = q; renderExpendituresView(); },
        setExpenditureCategoryFilter: (c) => { state.expCategoryFilter = c; renderExpendituresView(); },
        setExpenditureMethodFilter: (m) => { state.expMethodFilter = m; renderExpendituresView(); },
        openCofferModal,
        handleCofferEntryTypeChange,
        editCofferEntry,
        submitCofferForm,
        deleteCofferEntry,
        exportCoffersCsv,
        setCoffersPurposeFilter: (p) => { state.coffersPurposeFilter = p; renderCoffersView(); },
        setCoffersYearFilter: (y) => { state.coffersYearFilter = y; renderCoffersView(); },
        setCoffersChannelFilter: (ch) => { state.coffersChannelFilter = ch; renderCoffersView(); },
        setCoffersSearch: (q) => { state.coffersSearch = q; renderCoffersView(); },
        openNewMenuModal,
        editMenuItem,
        submitMenuItem,
        setMenuVisualMode,
        updateMenuEmojiPreview,
        handleMenuImageSelect,
        clearMenuImage,
        toggleAvailability,
        restockItem,
        deleteMenuItem,
        setMenuStudioCategoryFilter,
        setMenuStudioSearch,
        openNewCategoryModal,
        editCategory,
        pickCategoryIcon,
        submitCategoryForm,
        toggleCategoryStatus,
        deleteCategory,
        setActiveOperator,
        openNewStaffModal,
        editStaffMember,
        submitStaffForm,
        submitPinSwitch,
        setLoginBranchFilter,
        fillLoginDemoCredential,
        appendLoginPin,
        clearLoginPin,
        backspaceLoginPin,
        quickLoginAs,
        submitLoginScreen,
        logoutSession,
        openNewBranchModal,
        editBranch,
        submitBranchForm,
        submitCompanyProfile,
        resetDemoDatabase,
        setReportDatePreset,
        resetReportFilters,
        runReportQuery,
        loadReportsData,
        setReportPage,
        setReportPageSize,
        openReportExportModal,
        setReportExportFormat,
        toggleAllExportTables,
        toggleExportLedgerColumnOptions,
        submitReportExport,
        exportFullReportExcel,
        exportFullReportCsv,
        exportFullReportPdf,
        exportStandaloneNdaPdf,
        openModal,
        closeModal,
        setSalesStatusFilter: (st) => { state.salesStatusFilter = st; renderSalesView(); },
        setSalesSearch: (q) => { state.salesSearch = q; renderSalesView(); }
    };
})();

window.addEventListener('DOMContentLoaded', () => LiterosApp.init());
