import { useT } from "@/components/i18n-provider";
import { accountLabel, type AccountChoice, type AccountGroup } from "@/lib/accounting";

const groups: [AccountGroup, string][] = [["expense", "Expenses"], ["income", "Income"], ["asset", "Assets"], ["liability", "Liabilities"], ["equity", "Equity"]];

/** The chart of accounts as select options, grouped by kind; income comes first for money that came in. */
export function AccountOptions({ accounts, moneyIn }: { accounts: AccountChoice[]; moneyIn?: boolean }) {
  const t = useT();
  const order = moneyIn ? [groups[1], groups[0], ...groups.slice(2)] : groups;
  return order.map(([group, label]) => {
    const choices = accounts.filter((account) => account.group === group);
    return choices.length > 0 && <optgroup key={group} label={t(label)}>{choices.map((account) => <option key={account.id} value={account.id}>{accountLabel(account)}</option>)}</optgroup>;
  });
}
