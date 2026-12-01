import { SetMetadata } from '@nestjs/common';

export const ALLOW_OUTSIDE_SCHEDULE_KEY = 'allowOutsideSchedule';
export const AllowOutsideSchedule = () => SetMetadata(ALLOW_OUTSIDE_SCHEDULE_KEY, true);
