import type { Appliance as HomeAppliance } from '@/types/home';

// Reuse the Home DTOs as the single source of truth for the appliance shape.
// Appliances of any type are supported; there is no appliance category.
export type Appliance = HomeAppliance;

/** Editable fields only. Ownership is derived from the access token by the backend. */
export interface CreateApplianceInput {
  brand: string;
  modelNumber?: string | null;
  nickname?: string | null;
}

/** Every field is optional for PATCH; omitted fields stay unchanged. */
export interface UpdateApplianceInput {
  brand?: string;
  modelNumber?: string | null;
  nickname?: string | null;
}
