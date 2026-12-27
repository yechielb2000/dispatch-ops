import { VehicleStatus } from './repository';

type SearchableVehicle = {
  name: string;
  registrationNumber: string;
  status: VehicleStatus;
};

export function filterVehicles<T extends SearchableVehicle>(
  vehicles: T[],
  searchTerm: string,
  selectedStatuses: readonly VehicleStatus[] = [],
): T[] {
  const query = searchTerm.trim().toLocaleLowerCase('he-IL');
  return vehicles.filter(
    (vehicle) =>
      (!selectedStatuses.length || selectedStatuses.includes(vehicle.status)) &&
      (!query ||
        vehicle.name.toLocaleLowerCase('he-IL').includes(query) ||
        vehicle.registrationNumber.toLocaleLowerCase('he-IL').includes(query)),
  );
}
