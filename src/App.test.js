// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import App from './App.vue';

const { fakeChart, initChart } = vi.hoisted(() => {
  const fakeChart = {
    setOption: vi.fn(),
    getOption: vi.fn(() => ({ dataZoom: [{ start: 0, end: 100 }] })),
    convertToPixel: vi.fn(() => 150),
    clear: vi.fn(),
    dispose: vi.fn(),
    resize: vi.fn(),
    on: vi.fn()
  };
  return { fakeChart, initChart: vi.fn(() => fakeChart) };
});

vi.mock('echarts/core', () => ({ use: vi.fn(), init: initChart }));
vi.mock('echarts/charts', () => ({ BarChart: {} }));
vi.mock('echarts/components', () => ({ DataZoomComponent: {}, GridComponent: {}, MarkLineComponent: {}, TooltipComponent: {} }));
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {} }));

const norm = (text) => text.replace(/[\s\u00A0\u202F\u2009]/g, '');
const labelInput = (wrapper, labelText) =>
  wrapper.findAll('label').find((label) => label.text().startsWith(labelText)).find('input');
const amountInput = (wrapper, labelText) => {
  const label = wrapper.findAll('label').find((el) => el.text().startsWith(labelText));
  return label.attributes('for') ? wrapper.get(`#${label.attributes('for')}`) : label.get('input');
};
const button = (wrapper, text) =>
  wrapper.findAll('button').find((el) => el.text().startsWith(text));
const dd = (wrapper, dtText) =>
  wrapper.findAll('dt').find((el) => el.text().startsWith(dtText))?.element.parentElement.querySelector('dd') ?? null;
const ddText = (wrapper, dtText) => dd(wrapper, dtText)?.textContent ?? '';
const rubles = (wrapper, dtText) => Number(norm(ddText(wrapper, dtText)).replace('₽', ''));
const hintText = (wrapper, id) => wrapper.get(`#${id}`).text();
const lastOption = () => fakeChart.setOption.mock.calls.at(-1)?.[0];
const settle = async () => { await nextTick(); await nextTick(); };
const setAmount = async (wrapper, labelText, digits) => {
  const input = amountInput(wrapper, labelText);
  await input.trigger('focus');
  await input.setValue(digits);
  await input.trigger('blur');
  await settle();
};

describe('App: public UI through mounted component', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('renders the default mortgage and cash plans with the cashflow chart', async () => {
    const wrapper = mount(App);
    await settle();
    const mortgage = wrapper.find('article.card.mortgage');
    expect(mortgage.find('.kicker').text()).toBe('Ипотека');
    expect(mortgage.find('.big-label').text()).toBe('Покупка возможна через');
    expect(mortgage.find('.big').text()).toBe('3 года 5 месяцев');
    expect(norm(ddText(wrapper, 'Минимальный первоначальный взнос'))).toBe('2362799₽');
    expect(norm(ddText(wrapper, 'Фактический первоначальный взнос'))).toBe('2376672₽');
    expect(norm(ddText(wrapper, 'Сумма кредита'))).toBe('9437323₽');
    expect(norm(ddText(wrapper, 'Обязательный платёж'))).toBe('133780₽/мес.');
    expect(ddText(wrapper, 'Срок выплаты')).toBe('12 лет 2 месяца');
    expect(norm(ddText(wrapper, 'Переплата'))).toBe('13835378₽');
    expect(ddText(wrapper, 'Последний платёж')).toMatch(/^\d{1,2} [а-яё]+ \d{4} г\.$/);
    expect(dd(wrapper, 'Необязательный излишек')).toBeNull();
    const cash = wrapper.find('article.card.cash');
    expect(cash.find('.big-label').text()).toBe('Сможете купить через');
    expect(cash.find('.big').text()).toBe('16 лет 2 месяца');
    expect(initChart).toHaveBeenCalledTimes(1);
    const option = lastOption();
    expect(option.series.map((series) => series.name)).toEqual(['Тело кредита', 'Проценты', 'Ремонт', 'Накопления', 'Аренда']);
    expect(option.series.every((series) => series.stack === 'month')).toBe(true);
    expect(wrapper.find('.cf-badge').text()).toBe('Сделка');
    wrapper.unmount();
    expect(fakeChart.dispose).toHaveBeenCalled();
  });

  it('switches the repayment scenario between fast payoff and 30 years', async () => {
    const wrapper = mount(App);
    await settle();
    const fast = button(wrapper, 'Максимально быстро');
    const long = button(wrapper, 'Растянуть на 30 лет');
    expect(fast.classes()).toContain('active');
    expect(fast.attributes('aria-pressed')).toBe('true');
    expect(long.attributes('aria-pressed')).toBe('false');
    await long.trigger('click');
    await settle();
    expect(long.classes()).toContain('active');
    expect(fast.classes()).not.toContain('active');
    expect(ddText(wrapper, 'Срок выплаты')).toBe('30 лет');
    expect(norm(ddText(wrapper, 'Переплата'))).toBe('38780286₽');
    await fast.trigger('click');
    await settle();
    expect(fast.classes()).toContain('active');
    expect(ddText(wrapper, 'Срок выплаты')).toBe('12 лет 2 месяца');
  });

  it('shows the indexed renovation total separately from the savings goal in both repayment modes', async () => {
    const wrapper = mount(App);
    await button(wrapper, 'Без ремонта').trigger('click');
    const cost = amountInput(wrapper, 'Стоимость ремонта');
    expect(norm(cost.element.value)).toBe('1500000');
    expect(norm(cost.attributes('placeholder'))).toBe('1500000');
    for (const mode of ['Максимально быстро', 'Растянуть на 30 лет']) {
      await button(wrapper, mode).trigger('click');
      await settle();
      expect(wrapper.get('.mortgage .big').text()).toBe('7 лет 9 месяцев');
      expect(norm(ddText(wrapper, 'Ремонт на дату сделки'))).toBe('2189315₽');
      expect(dd(wrapper, 'Ремонт на дату сделки').closest('dl')).not.toBe(dd(wrapper, 'Всего необходимых накоплений').closest('dl'));
      expect(norm(hintText(wrapper, 'renovation-cost-hint'))).toContain(norm('К сделке через 7 лет 9 месяцев при росте цен на 5% в год ремонт будет стоить 2 189 315 ₽.'));
      expect(norm(ddText(wrapper, 'Накопить на ремонт'))).toBe('2117719₽');
      expect(rubles(wrapper, 'Резерв на временный дефицит')).toBeGreaterThan(0);
      const sum = rubles(wrapper, 'Фактический первоначальный взнос') + rubles(wrapper, 'Накопить на ремонт') + rubles(wrapper, 'Резерв на временный дефицит');
      expect(Math.abs(rubles(wrapper, 'Всего необходимых накоплений') - sum)).toBeLessThanOrEqual(1);
      const renovationBars = lastOption().series.find((series) => series.name === 'Ремонт').data;
      expect(renovationBars.slice(93, 99)).toEqual(Array(6).fill(Math.round(1_500_000 * 1.05 ** (93 / 12) / 6)));
      expect(renovationBars.filter(Boolean)).toHaveLength(6);
    }
    expect(dd(wrapper, 'Аренда до переезда')).not.toBeNull();
    expect(wrapper.findAll('.cf-badge').map((badge) => badge.text())).toEqual(['Сделка', 'Переезд']);
    expect(lastOption().series[0].markLine.data).toHaveLength(2);
    wrapper.unmount();
  });

  it('describes the repair savings, positive deficit reserve and reason for waiting through focusable hints', async () => {
    const wrapper = mount(App, { attachTo: document.body });
    await button(wrapper, 'Без ремонта').trigger('click');
    for (const id of ['renovation-cost-hint', 'renovation-savings-hint', 'deficit-reserve-hint', 'savings-goal-hint']) {
      const trigger = wrapper.get(`[aria-describedby="${id}"]`);
      expect(trigger.attributes('tabindex')).toBe('0');
      expect(trigger.attributes('aria-label')).toBeTruthy();
      expect(trigger.get(`#${id}`).attributes('role')).toBe('tooltip');
      trigger.element.focus();
      expect(document.activeElement).toBe(trigger.element);
    }
    expect(hintText(wrapper, 'renovation-savings-hint')).toContain('не покроют будущий свободный доход и доходность накоплений');
    expect(hintText(wrapper, 'deficit-reserve-hint')).toContain('Если бюджета не хватает на аренду и обязательный платёж по ипотеке, разницу покрывает резерв. Стоимость работ в резерв не входит.');
    expect(hintText(wrapper, 'savings-goal-hint')).toContain('Одного минимального взноса может не хватить.');
    expect(hintText(wrapper, 'savings-goal-hint')).toContain('аренду, платежи по кредиту и ремонт до переезда, разницу нужно накопить к сделке');
    await button(wrapper, 'С ремонтом').trigger('click');
    expect(wrapper.find('.renovation-fields').exists()).toBe(false);
    expect(dd(wrapper, 'Накопить на ремонт')).toBeNull();
    expect(dd(wrapper, 'Ремонт на дату сделки')).toBeNull();
    expect(dd(wrapper, 'Резерв на временный дефицит')).toBeNull();
    expect(hintText(wrapper, 'savings-goal-hint')).not.toMatch(/ремонт|аренду/);
    wrapper.unmount();
  });

  it('updates the indexed repair amount when cost, duration, growth or deal timing changes', async () => {
    const wrapper = mount(App);
    await button(wrapper, 'Без ремонта').trigger('click');
    await setAmount(wrapper, 'Стоимость ремонта', '2000000');
    expect(norm(amountInput(wrapper, 'Стоимость ремонта').element.value)).toBe('2000000');
    expect(norm(ddText(wrapper, 'Ремонт на дату сделки'))).toBe('3090067₽');
    await labelInput(wrapper, 'Срок ремонта').setValue('9');
    expect(rubles(wrapper, 'Ремонт на дату сделки')).toBeGreaterThan(3090067);
    await labelInput(wrapper, 'Коэффициент удорожания недвижимости').setValue('4');
    expect(rubles(wrapper, 'Ремонт на дату сделки')).toBeLessThan(3090067);
    expect(hintText(wrapper, 'renovation-cost-hint')).toContain('при росте цен на 4% в год');
    await labelInput(wrapper, 'Коэффициент удорожания недвижимости').setValue('0');
    expect(norm(ddText(wrapper, 'Ремонт на дату сделки'))).toBe('2000000₽');
    await labelInput(wrapper, 'Коэффициент удорожания недвижимости').setValue('5');
    await setAmount(wrapper, 'Текущие накопления', '9000000');
    expect(norm(ddText(wrapper, 'Ремонт на дату сделки'))).toBe('2000000₽');
    expect(hintText(wrapper, 'renovation-cost-hint')).toContain('Сделка возможна сейчас, поэтому рост цен (5% в год) не изменит стоимость');
    wrapper.unmount();
  });

  it('adapts the hints to a cash purchase and to a zero deficit reserve', async () => {
    const wrapper = mount(App);
    await button(wrapper, 'Без ремонта').trigger('click');
    await setAmount(wrapper, 'Текущие накопления', '15000000');
    expect(wrapper.get('.mortgage .kicker').text()).toBe('Покупка без кредита');
    expect(norm(ddText(wrapper, 'Резерв на временный дефицит'))).toBe('0₽');
    expect(dd(wrapper, 'Минимальный первоначальный взнос')).toBeNull();
    expect(hintText(wrapper, 'deficit-reserve-hint')).toContain('резерв на аренду не нужен');
    expect(hintText(wrapper, 'deficit-reserve-hint')).not.toMatch(/ипотек|платёж|не хватает/);
    expect(hintText(wrapper, 'savings-goal-hint')).toContain('полную стоимость квартиры. Если бюджет и доходность накоплений не покроют аренду и ремонт');
    expect(hintText(wrapper, 'savings-goal-hint')).not.toMatch(/взнос|ипотек|кредит/);
    await setAmount(wrapper, 'Накопления в месяц', '0');
    expect(rubles(wrapper, 'Резерв на временный дефицит')).toBeGreaterThan(0);
    expect(hintText(wrapper, 'deficit-reserve-hint')).toContain('Если бюджета не хватает на аренду, разницу покрывает резерв.');
    await button(wrapper, 'С ремонтом').trigger('click');
    expect(hintText(wrapper, 'savings-goal-hint')).toBe('К сделке нужно накопить полную стоимость квартиры.');
    wrapper.unmount();
  });

  it('does not show stale renovation amounts, dates or goal hints when there is no plan', async () => {
    const wrapper = mount(App);
    await button(wrapper, 'Без ремонта').trigger('click');
    expect(norm(ddText(wrapper, 'Ремонт на дату сделки'))).toBe('2189315₽');
    await labelInput(wrapper, 'Срок ремонта').setValue('0');
    expect(wrapper.get('.mortgage p.empty').text()).toBe('Для ремонта с ненулевой стоимостью укажите срок не менее 1 месяца');
    const expectNoPlanDetails = () => {
      expect(wrapper.find('.mortgage-date').exists()).toBe(false);
      expect(dd(wrapper, 'Ремонт на дату сделки')).toBeNull();
      expect(wrapper.find('#deficit-reserve-hint').exists()).toBe(false);
      expect(wrapper.find('#savings-goal-hint').exists()).toBe(false);
      expect(hintText(wrapper, 'renovation-cost-hint')).toBe('Вы указали стоимость ремонта сегодня. Стоимость на дату сделки появится, когда будет доступен план покупки.');
    };
    expectNoPlanDetails();
    await labelInput(wrapper, 'Срок ремонта').setValue('6');
    expect(norm(ddText(wrapper, 'Ремонт на дату сделки'))).toBe('2189315₽');
    await setAmount(wrapper, 'Накопления в месяц', '0');
    expect(wrapper.get('.mortgage p.empty').text()).toContain('выполнимый план покупки не найден');
    expectNoPlanDetails();
    wrapper.unmount();
  });

  it('edits money inputs, filters non-digits and recalculates the plan', async () => {
    const wrapper = mount(App);
    await settle();
    expect(wrapper.find('article.card.mortgage .big').text()).toBe('3 года 5 месяцев');
    await setAmount(wrapper, 'Текущие накопления', '6000000');
    expect(norm(amountInput(wrapper, 'Текущие накопления').element.value)).toBe('6000000');
    expect(wrapper.find('article.card.mortgage .big').text()).toBe('0 месяцев');
    expect(norm(ddText(wrapper, 'Фактический первоначальный взнос'))).toBe('6000000₽');
    expect(norm(ddText(wrapper, 'Всего необходимых накоплений'))).toBe('6000000₽');
    expect(hintText(wrapper, 'savings-goal-hint')).toContain('не минимальный порог покупки');
    expect(dd(wrapper, 'Необязательный излишек')).toBeNull();
    const savings = amountInput(wrapper, 'Текущие накопления');
    await savings.trigger('focus');
    await savings.setValue('12abc34');
    expect(norm(savings.element.value)).toBe('1234');
  });

  it('edits the mortgage rate and recalculates the annuity', async () => {
    const wrapper = mount(App);
    await settle();
    await labelInput(wrapper, 'Ставка кредита').setValue('12');
    await settle();
    expect(wrapper.find('article.card.mortgage .big').text()).toBe('3 года 5 месяцев');
    expect(norm(ddText(wrapper, 'Обязательный платёж'))).toBe('97073₽/мес.');
    expect(norm(ddText(wrapper, 'Переплата'))).toBe('5731134₽');
  });

  it('edits the down payment percent and recalculates the goal', async () => {
    const wrapper = mount(App);
    await settle();
    await labelInput(wrapper, 'Первоначальный взнос').setValue('10');
    await settle();
    expect(wrapper.find('article.card.mortgage .big').text()).toBe('2 года 7 месяцев');
    expect(norm(ddText(wrapper, 'Минимальный первоначальный взнос'))).toBe('1134329₽');
    expect(norm(ddText(wrapper, 'Фактический первоначальный взнос'))).toBe('1729976₽');
  });

  it('edits the property price and recalculates the loan', async () => {
    const wrapper = mount(App);
    await settle();
    await setAmount(wrapper, 'Стоимость недвижимости', '1000000');
    expect(wrapper.find('article.card.mortgage .big').text()).toBe('5 месяцев');
    expect(norm(ddText(wrapper, 'Сумма кредита'))).toBe('766938₽');
    expect(norm(ddText(wrapper, 'Переплата'))).toBe('39100₽');
  });

  it('shows empty states when no feasible plan exists', async () => {
    const wrapper = mount(App);
    await settle();
    await setAmount(wrapper, 'Накопления в месяц', '0');
    await setAmount(wrapper, 'Аренда в месяц', '0');
    expect(wrapper.find('article.card.mortgage p.empty').text()).toBe('При этих параметрах выполнимый план покупки не найден в горизонте 30 лет.');
    expect(wrapper.find('article.card.cash p.empty').text()).toBe('При этих параметрах выполнимая покупка за накопления не найдена в горизонте 60 лет.');
    expect(wrapper.find('p.warning').text()).toBe('Нет выполнимого плана для отображения графика.');
    expect(fakeChart.clear).toHaveBeenCalled();
  });

  it('shows the chart failure warning when rendering throws', async () => {
    fakeChart.setOption.mockImplementationOnce(() => { throw new Error('canvas is broken'); });
    const wrapper = mount(App);
    await settle();
    expect(wrapper.text()).toContain('Не удалось построить график — проверьте параметры.');
    expect(wrapper.find('.cashflow-echarts').attributes('style')).toContain('display: none');
  });

  it('shows and hides the badge tooltip on hover', async () => {
    const wrapper = mount(App);
    await settle();
    const badge = wrapper.find('.cf-badge');
    await badge.trigger('mouseenter', { clientX: 200, clientY: 100 });
    const tip = wrapper.find('.chart-tooltip');
    expect(tip.exists()).toBe(true);
    expect(tip.text()).toMatch(/^Сделка: [а-яё]+ \d{4}$/);
    await badge.trigger('mouseleave');
    await settle();
    expect(wrapper.find('.chart-tooltip').exists()).toBe(false);
  });

  it('resets all parameters with the reset button', async () => {
    const wrapper = mount(App);
    await settle();
    await setAmount(wrapper, 'Текущие накопления', '6000000');
    await button(wrapper, 'Растянуть на 30 лет').trigger('click');
    await button(wrapper, 'Без ремонта').trigger('click');
    await settle();
    expect(wrapper.find('.renovation-fields').exists()).toBe(true);
    await wrapper.find('button[aria-label="Сбросить пример"]').trigger('click');
    await settle();
    expect(wrapper.find('.renovation-fields').exists()).toBe(false);
    expect(button(wrapper, 'Максимально быстро').classes()).toContain('active');
    expect(wrapper.find('article.card.mortgage .big').text()).toBe('3 года 5 месяцев');
    expect(norm(amountInput(wrapper, 'Текущие накопления').element.value)).toBe('0');
  });
});
