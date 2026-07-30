export interface TimeSlot {
  start: string;
  end: string;
}

export interface AvailabilityReport {
  checkedAt: string;
  windowStart: string;
  windowEnd: string;
  slots: TimeSlot[];
  hasAvailability: boolean;
  source: string;
}

export interface CalendlyProvider {
  readonly name: string;
  fetchSlots(windowStart: Date, windowEnd: Date): Promise<TimeSlot[]>;
}

export interface SlackNotifier {
  readonly name: string;
  postReport(report: AvailabilityReport): Promise<void>;
}

export interface TelegramNotifier {
  readonly name: string;
  postAlert(report: AvailabilityReport): Promise<void>;
}

export type CalendlyProviderKind = "api" | "scrape" | "mock";
export type SlackNotifierKind = "webhook" | "bot" | "mock";
export type TelegramNotifierKind = "bot" | "mock";
