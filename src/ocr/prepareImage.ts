import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export async function prepareReceipt(uri: string): Promise<{ uri: string; base64: string }> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: 1600 });
  context.resize({ width: 1400 });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    base64: true,
    compress: 0.72,
    format: SaveFormat.JPEG,
  });
  if (!saved.base64) throw new Error("Could not read that photo.");
  return { uri: saved.uri, base64: saved.base64 };
}
