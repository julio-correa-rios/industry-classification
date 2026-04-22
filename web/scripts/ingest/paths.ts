import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** Repo root (Industry-classification/): three levels up from scripts/ingest/ */
export const REPO_ROOT = path.resolve(__dirname, '../../..')

export const DATA = {
  hs2017: path.join(REPO_ROOT, 'data', 'HS2017.json'),
  hs2022: path.join(REPO_ROOT, 'data', 'HS2022.json'),
  isic4: path.join(REPO_ROOT, 'data', 'ISIC_REV_4.txt'),
  cpc21xlsx: path.join(REPO_ROOT, 'data', 'CPC_Ver_2.1_Exp_Notes_Updated_3Apr2025.xlsx'),
  cpcHs2017: path.join(REPO_ROOT, 'data', 'CPC21-HS2017.csv'),
  cpcIsic: path.join(REPO_ROOT,'data', 'CPC2.1_to_ISIC4.txt'),
} as const
