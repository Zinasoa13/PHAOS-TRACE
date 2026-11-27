import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

export interface ImageLocale {
  uri: string;
  type_mime: string;
  width?: number;
  height?: number;
}

export interface ImageCompressee extends ImageLocale {
  uri: string;
  type_mime: 'image/jpeg';
}

const LARGEUR_MAX_PIXELS = 1600;
const QUALITE_JPEG = 0.7;

/** Redimensionne les grands clichés et les convertit en JPEG compressé. */
export async function compresserImage(photo: ImageLocale): Promise<ImageCompressee> {
  const dimensionMax = Math.max(photo.width || 0, photo.height || 0);
  const actions = dimensionMax > LARGEUR_MAX_PIXELS
    ? [{ resize: photo.width! >= photo.height! ? { width: LARGEUR_MAX_PIXELS } : { height: LARGEUR_MAX_PIXELS } }]
    : [];
  const resultat = await manipulateAsync(photo.uri, actions, {
    compress: QUALITE_JPEG,
    format: SaveFormat.JPEG,
  });

  return {
    ...photo,
    uri: resultat.uri,
    type_mime: 'image/jpeg',
    width: resultat.width,
    height: resultat.height,
  };
}

export async function compresserImages<T extends ImageLocale>(photos: T[]): Promise<Array<T & ImageCompressee>> {
  const resultat: Array<T & ImageCompressee> = [];
  for (const photo of photos) {
    resultat.push({ ...photo, ...await compresserImage(photo) });
  }
  return resultat;
}
