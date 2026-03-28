import fs from "node:fs/promises";
import path from "node:path";

function createNoopVisualAssetStore() {
  return {
    enabled: false,
    async uploadVisualAssets() {
      return [];
    }
  };
}

function getContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  if (extension === ".pdf") {
    return "application/pdf";
  }

  if (extension === ".jpg" || extension === ".jpeg") {
    return "image/jpeg";
  }

  return "application/octet-stream";
}

function buildPublicUrl(baseUrl, bucket, objectPath) {
  return new URL(`/storage/v1/object/public/${bucket}/${objectPath}`, baseUrl).toString();
}

export function createVisualAssetStore({ supabaseUrl, serviceRoleKey, bucket }) {
  if (!supabaseUrl || !serviceRoleKey || !bucket) {
    return createNoopVisualAssetStore();
  }

  return {
    enabled: true,
    async uploadVisualAssets(topic, assets) {
      const uploaded = [];

      for (const asset of assets || []) {
        const files = [
          { kind: "jpg", filePath: asset.jpgPath },
          { kind: "pdf", filePath: asset.pdfPath }
        ];

        for (const file of files) {
          if (!file.filePath) {
            continue;
          }

          const fileName = path.basename(file.filePath);
          const objectPath = `visuals/${Date.now()}-${topic.toLowerCase().replace(/[^a-z0-9]+/g, "-")}/${fileName}`;
          const uploadUrl = new URL(`/storage/v1/object/${bucket}/${objectPath}`, supabaseUrl).toString();
          const fileBuffer = await fs.readFile(file.filePath);

          const response = await fetch(uploadUrl, {
            method: "POST",
            headers: {
              "apikey": serviceRoleKey,
              "Authorization": `Bearer ${serviceRoleKey}`,
              "x-upsert": "true",
              "Content-Type": getContentType(file.filePath)
            },
            body: fileBuffer
          });

          const text = await response.text();

          if (!response.ok) {
            throw new Error(`Supabase storage upload failed with status ${response.status}: ${text}`);
          }

          uploaded.push({
            title: asset.title,
            kind: file.kind,
            bucket,
            objectPath,
            publicUrl: buildPublicUrl(supabaseUrl, bucket, objectPath)
          });
        }
      }

      return uploaded;
    }
  };
}
