import { Asset } from "expo-asset";

const receipt = require("../../assets/samples/copper-tap-receipt.png") as number;

export async function sampleReceiptUri(): Promise<string> {
  const asset = Asset.fromModule(receipt);
  await asset.downloadAsync();
  const uri = asset.localUri ?? asset.uri;
  if (!uri) throw new Error("The sample receipt is missing.");
  return uri;
}
