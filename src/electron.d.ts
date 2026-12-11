declare module "electron" {
  export const clipboard: {
    availableFormats(type?: string): string[];
    readText(format?: string): string;
    writeText(text: string, type?: string): void;
    readBuffer(format: string): Buffer | null;
    writeBuffer(format: string, buffer: Buffer, type?: string): void;
    clear(): void;
  };
}
