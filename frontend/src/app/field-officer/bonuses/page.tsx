'use client';

import RoleBonusesPageShell from '@/components/RoleBonusesPageShell';

export default function FieldOfficerBonusesPage() {
  return (
    <RoleBonusesPageShell
      role="FIELD_OFFICER"
      portalTitle="ვიზიტორი (საველე მონიტორინგი)"
      portalSubtitle="საველე ვიზიტების დეპარტამენტის პორტალი"
      portalIcon="directions_walk"
      homeHref="/field-officer"
      homeLabel="საველე დავალებები"
      bonusesHref="/field-officer/bonuses"
      recordsLabel="შესრულებული ვიზიტები"
    />
  );
}
