export type Connector = 'CCS2' | 'Type 2';

export interface ChargingStation {
  id: string;
  name: string;
  location: string;
  power: number;
  connector: Connector;
  maintenance: { start: string; end: string } | null;
}
