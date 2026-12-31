import { createToolRegistry } from '../registry';
import { customersTools } from './customersTools';
import { fleetTools } from './fleetTools';
import { paymentsTools } from './paymentsTools';
import { reportsTools } from './reportsTools';
import { tripsTools } from './tripsTools';

export const dispatchToolRegistry = createToolRegistry([
  ...tripsTools,
  ...customersTools,
  ...fleetTools,
  ...paymentsTools,
  ...reportsTools,
]);
