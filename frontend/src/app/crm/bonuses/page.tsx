'use client';

import RoleBonusesPageShell from '@/components/RoleBonusesPageShell';

export default function CrmBonusesPage() {
  return (
    <RoleBonusesPageShell
      role="OPERATOR"
      portalTitle="კრედიტ მენეჯერი (CRM & ქოლ-ცენტრი)"
      portalSubtitle="კრედიტ მენეჯერი & CRM კონსოლი"
      portalIcon="support_agent"
      homeHref="/crm"
      homeLabel="სამუშაო რეესტრი"
      bonusesHref="/crm/bonuses"
      recordsLabel="შედეგიანი საქმეები (PTP / დაფარული)"
    />
  );
}
