'use client';

import RoleBonusesPageShell from '@/components/RoleBonusesPageShell';

export default function FieldOfficerBonusesPage() {
  return (
    <RoleBonusesPageShell
      role="FIELD_OFFICER"
      portalTitle="ვიზიტორი"
      portalSubtitle="ვიზიტორის პორტალი"
      portalIcon="directions_walk"
      homeHref="/field-officer"
      homeLabel="ვიზიტორის დავალებები"
      bonusesHref="/field-officer/bonuses"
      recordsLabel="შესრულებული ვიზიტები"
    />
  );
}
