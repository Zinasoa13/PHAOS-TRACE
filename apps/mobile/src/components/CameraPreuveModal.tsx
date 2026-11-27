import React, { useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Image,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

export interface PhotoPreuveItem {
  id: string;
  uri: string;
  type_mime: string;
  date_capture: string;
  width?: number;
  height?: number;
}

interface CameraPreuveModalProps {
  visible: boolean;
  photos: PhotoPreuveItem[];
  onChangePhotos: (photos: PhotoPreuveItem[]) => void;
  onClose: () => void;
}

export const CameraPreuveModal: React.FC<CameraPreuveModalProps> = ({
  visible,
  photos,
  onChangePhotos,
  onClose,
}) => {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [captureEnCours, setCaptureEnCours] = useState(false);
  const [photoEnApercu, setPhotoEnApercu] = useState<PhotoPreuveItem | null>(null);

  const prendrePhoto = async () => {
    if (!cameraRef.current || captureEnCours) return;

    try {
      setCaptureEnCours(true);
      const cliché = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        skipProcessing: false,
      });

      if (cliché?.uri) {
        const nouvellePhoto: PhotoPreuveItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          uri: cliché.uri,
          type_mime: 'image/jpeg',
          date_capture: new Date().toISOString(),
          width: cliché.width,
          height: cliché.height,
        };
        onChangePhotos([...photos, nouvellePhoto]);
        setPhotoEnApercu(nouvellePhoto);
      }
    } catch {
      Alert.alert(
        'Erreur caméra',
        'Impossible de capturer la photo. Veuillez réessayer.',
      );
    } finally {
      setCaptureEnCours(false);
    }
  };

  const supprimerPhoto = (id: string) => {
    onChangePhotos(photos.filter((p) => p.id !== id));
    if (photoEnApercu?.id === id) {
      setPhotoEnApercu(null);
    }
  };

  const reprendrePhoto = (id: string) => {
    supprimerPhoto(id);
    setPhotoEnApercu(null);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        {/* En-tête */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            Preuves Visuelles ({photos.length})
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>Terminer</Text>
          </TouchableOpacity>
        </View>

        {/* Zone caméra ou aperçu plein cadre */}
        {photoEnApercu ? (
          <View style={styles.previewZone}>
            <Image
              source={{ uri: photoEnApercu.uri }}
              style={styles.fullPreviewImage}
              resizeMode="contain"
            />
            <View style={styles.previewActions}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.retakeBtn]}
                onPress={() => reprendrePhoto(photoEnApercu.id)}
              >
                <Text style={styles.actionBtnText}>Reprendre</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, styles.deleteBtn]}
                onPress={() => supprimerPhoto(photoEnApercu.id)}
              >
                <Text style={styles.actionBtnText}>Supprimer</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, styles.keepBtn]}
                onPress={() => setPhotoEnApercu(null)}
              >
                <Text style={styles.actionBtnText}>Conserver</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : !permission ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#ffffff" />
          </View>
        ) : !permission.granted ? (
          <View style={styles.centered}>
            <Text style={styles.permissionText}>
              L’accès à la caméra est requis pour photographier les colis et
              étiquettes.
            </Text>
            <TouchableOpacity
              style={styles.grantBtn}
              onPress={requestPermission}
            >
              <Text style={styles.grantBtnText}>Autoriser la caméra</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.cameraContainer}>
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing="back"
            />
            <View style={styles.shutterBar}>
              <TouchableOpacity
                style={styles.shutterButton}
                onPress={prendrePhoto}
                disabled={captureEnCours}
              >
                {captureEnCours ? (
                  <ActivityIndicator color="#111827" />
                ) : (
                  <View style={styles.shutterInner} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Vignettes des clichés capturés */}
        <View style={styles.thumbsSection}>
          <Text style={styles.thumbsLabel}>
            Clichés enregistrés (minimum 1 requis)
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {photos.map((photo, index) => (
              <View key={photo.id} style={styles.thumbCard}>
                <TouchableOpacity onPress={() => setPhotoEnApercu(photo)}>
                  <Image
                    source={{ uri: photo.uri }}
                    style={styles.thumbImage}
                  />
                </TouchableOpacity>
                <View style={styles.thumbFooter}>
                  <Text style={styles.thumbIndex}>#{index + 1}</Text>
                  <TouchableOpacity onPress={() => supprimerPhoto(photo.id)}>
                    <Text style={styles.thumbDeleteText}>Suppr.</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  header: {
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1e293b',
  },
  headerTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  closeBtnText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 13,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permissionText: {
    color: '#e2e8f0',
    textAlign: 'center',
    marginBottom: 16,
    fontSize: 14,
  },
  grantBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 8,
  },
  grantBtnText: {
    color: '#ffffff',
    fontWeight: '600',
  },
  cameraContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  camera: {
    ...StyleSheet.absoluteFill,
  },
  shutterBar: {
    alignItems: 'center',
    paddingVertical: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  shutterButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  shutterInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#ffffff',
  },
  previewZone: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 12,
  },
  fullPreviewImage: {
    flex: 1,
    width: '100%',
    borderRadius: 10,
  },
  previewActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 12,
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  retakeBtn: {
    backgroundColor: '#d97706',
  },
  deleteBtn: {
    backgroundColor: '#dc2626',
  },
  keepBtn: {
    backgroundColor: '#059669',
  },
  actionBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  thumbsSection: {
    backgroundColor: '#1e293b',
    padding: 12,
  },
  thumbsLabel: {
    color: '#cbd5e1',
    fontSize: 12,
    marginBottom: 8,
    fontWeight: '600',
  },
  thumbCard: {
    width: 84,
    marginRight: 10,
    backgroundColor: '#0f172a',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#334155',
  },
  thumbImage: {
    width: 84,
    height: 64,
  },
  thumbFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  thumbIndex: {
    color: '#94a3b8',
    fontSize: 11,
  },
  thumbDeleteText: {
    color: '#f87171',
    fontSize: 11,
    fontWeight: '600',
  },
});
