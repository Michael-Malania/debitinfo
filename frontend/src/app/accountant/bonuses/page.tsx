'use client';

import RoleBonusesPageShell from '@/components/RoleBonusesPageShell';

export default function AccountantBonusesPage() {
  return (
    <RoleBonusesPageShell
      role="ACCOUNTANT"
      portalTitle="მთავარი ბუღალტერი"
      portalSubtitle="ფინანსური აღრიცხვისა & გადახდების პორტალი"
      portalIcon="account_balance_wallet"
      homeHref="/accountant"
      homeLabel="გადახდის ქვითრები"
      bonusesHref="/accountant/bonuses"
      recordsLabel="დადასტურებული ქვითრები & ორდერები"
    />
  );
}
