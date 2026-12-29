declare module "butterchurn" {
  interface Visualizer {
    loadPreset(preset: object, blendSeconds: number): void;
    setRendererSize(width: number, height: number): void;
    render(options: {
      audioLevels: {
        timeByteArray: Uint8Array;
        timeByteArrayL: Uint8Array;
        timeByteArrayR: Uint8Array;
      };
    }): void;
  }
  const butterchurn: {
    createVisualizer(
      context: AudioContext | null,
      canvas: HTMLCanvasElement,
      options: {
        width: number;
        height: number;
        pixelRatio?: number;
        textureRatio?: number;
      },
    ): Visualizer;
  };
  export default butterchurn;
}

declare module "butterchurn-presets" {
  const pack: { getPresets(): Record<string, object> };
  export default pack;
}
