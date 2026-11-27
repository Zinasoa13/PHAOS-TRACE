import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
  Modal,
} from 'react-native';
import { useGeolocation } from '../hooks/useGeolocation';
import {
  CameraPreuveModal,
  PhotoPreuveItem,
} from '../components/CameraPreuveModal';
import {
  inventaireApi,
  EntrepotItem,
} from '../services/inventaire.api';
import { useAuthStore } from '../store/auth.store';

export const ReceptionInventaireScreen: React.FC = () => {
  const user = useAuthStore((state) => state.user);

  // Données de formulaire
  const [entrepots, setEntrepots] = useState<EntrepotItem[]>([]);
  const [entrepotSelectionne, setEntrepotSelectionne] =
    useState<EntrepotItem | null>(null);
  const [modalEntrepotsVisible, setModalEntrepotsVisible] = useState(false);
  const [chargementEntrepots, setChargementEntrepots] = useState(true);

  const [nomResponsable, setNomResponsable] = useState(
    user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username : '',
  );
  const [contactResponsable, setContactResponsable] = useState(
    user?.phoneNumber || '',
  );

  // Photos de preuve
  const [photos, setPhotos] = useState<PhotoPreuveItem[]>([]);
  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [photoAgrandie, setPhotoAgrandie] = useState<PhotoPreuveItem | null>(
    null,
  );

  // Géolocalisation automatique
  const {
    coordonnees,
    enChargement: gpsEnChargement,
    erreur: gpsErreur,
    permissionAccordee,
    rafraichirPosition,
    demanderPermission,
  } = useGeolocation();

  // État de soumission
  const [enSoumission, setEnSoumission] = useState(false);

  // Chargement des entrepôts récepteurs au montage
  useEffect(() => {
    let monte = true;
    const charger = async () => {
      try {
        setChargementEntrepots(true);
        const liste = await inventaireApi.listerEntrepots();
        if (monte) {
          setEntrepots(liste);
          if (liste.length > 0 && !entrepotSelectionne) {
            setEntrepotSelectionne(liste[0]);
          }
        }
      } catch {
        // En cas d'erreur réseau
      } finally {
        if (monte) setChargementEntrepots(false);
      }
    };
    charger();
    return () => {
      monte = false;
    };
  }, []);

  // Règles de validation pour le bouton de soumission
  const aGpsValide =
    coordonnees !== null &&
    typeof coordonnees.latitude === 'number' &&
    typeof coordonnees.longitude === 'number';

  const aPhotosValides = photos.length > 0;
  const aEntrepot = entrepotSelectionne !== null;
  const aNomResponsable = nomResponsable.trim().length > 0;

  // Le bouton de soumission est verrouillé si GPS absent OU 0 photo OU champs obligatoires vides
  const formulaireComplet =
    aGpsValide && aPhotosValides && aEntrepot && aNomResponsable && !enSoumission;

  const handleSupprimerPhoto = (id: string) => {
    setPhotos((anciennes) => anciennes.filter((p) => p.id !== id));
  };

  const handleSoumettre = async () => {
    if (!formulaireComplet || !entrepotSelectionne || !coordonnees) {
      return;
    }

    try {
      setEnSoumission(true);

      const resultat = await inventaireApi.soumettreReception({
        entrepot_id: entrepotSelectionne.id,
        nom_responsable: nomResponsable.trim(),
        contact_responsable: contactResponsable.trim() || undefined,
        latitude: coordonnees.latitude,
        longitude: coordonnees.longitude,
        photos,
      });

      if (resultat.success) {
        Alert.alert(
          'Réception Enregistrée',
          `L'inventaire pour l'entrepôt "${entrepotSelectionne.nom}" a été transmis avec succès.\nScore de risque attribué : ${resultat.score_risque?.toUpperCase() || 'VERT'}`,
          [
            {
              text: 'OK',
              onPress: () => {
                // Réinitialiser les photos après soumission réussie
                setPhotos([]);
              },
            },
          ],
        );
      }
    } catch (err: any) {
      Alert.alert(
        'Échec de la soumission',
        err?.message || 'Une erreur est survenue lors de l’envoi de l’inventaire.',
      );
    } finally {
      setEnSoumission(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.titrePrincipal}>Réception d'Inventaire</Text>
      <Text style={styles.sousTitre}>
        Enregistrement obligatoire avec localisation GPS certifiée et photos des colis
      </Text>

      {/* 1. Sélection de l'entrepôt récepteur */}
      <View style={styles.carte}>
        <Text style={styles.labelSection}>1. Entrepôt récepteur *</Text>
        {chargementEntrepots ? (
          <ActivityIndicator color="#0284c7" style={{ marginVertical: 8 }} />
        ) : (
          <TouchableOpacity
            style={styles.selecteurEntrepot}
            onPress={() => setModalEntrepotsVisible(true)}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.nomEntrepotChoisi}>
                {entrepotSelectionne
                  ? entrepotSelectionne.nom
                  : 'Sélectionner un entrepôt...'}
              </Text>
              {entrepotSelectionne?.libelle_lieu ? (
                <Text style={styles.lieuEntrepotChoisi}>
                  📍 {entrepotSelectionne.libelle_lieu}
                </Text>
              ) : null}
            </View>
            <Text style={styles.chevronIcon}>▼</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 2. Responsable et contact */}
      <View style={styles.carte}>
        <Text style={styles.labelSection}>2. Responsable de réception *</Text>
        <Text style={styles.labelChamp}>Nom et prénom *</Text>
        <TextInput
          style={styles.input}
          value={nomResponsable}
          onChangeText={setNomResponsable}
          placeholder="Ex: Jean Rakoto"
          placeholderTextColor="#94a3b8"
        />

        <Text style={styles.labelChamp}>Téléphone / Contact</Text>
        <TextInput
          style={styles.input}
          value={contactResponsable}
          onChangeText={setContactResponsable}
          placeholder="Ex: +261 34 00 000 00"
          placeholderTextColor="#94a3b8"
          keyboardType="phone-pad"
        />
      </View>

      {/* 3. Coordonnées GPS prélevées automatiquement (lecture seule) */}
      <View style={styles.carte}>
        <View style={styles.enTeteLigne}>
          <Text style={styles.labelSection}>3. Position GPS certifiée *</Text>
          <TouchableOpacity
            onPress={rafraichirPosition}
            disabled={gpsEnChargement}
            style={styles.boutonRafraichirGps}
          >
            <Text style={styles.texteRafraichirGps}>
              {gpsEnChargement ? 'Recherche...' : '🔄 Actualiser'}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.texteAide}>
          Le relevé automatique garantit l'intégrité de la localisation. La saisie
          manuelle est désactivée.
        </Text>

        {gpsEnChargement ? (
          <View style={styles.blocEtatGps}>
            <ActivityIndicator size="small" color="#2563eb" />
            <Text style={styles.texteEtatGps}>Acquisition du signal GPS en cours...</Text>
          </View>
        ) : aGpsValide ? (
          <View style={styles.blocGpsValide}>
            <View style={styles.grilleGps}>
              <View style={styles.celluleGps}>
                <Text style={styles.titreGps}>Latitude</Text>
                <Text style={styles.valeurGps}>
                  {coordonnees?.latitude.toFixed(6)}°
                </Text>
              </View>
              <View style={styles.celluleGps}>
                <Text style={styles.titreGps}>Longitude</Text>
                <Text style={styles.valeurGps}>
                  {coordonnees?.longitude.toFixed(6)}°
                </Text>
              </View>
            </View>
            {coordonnees?.precisionMetres ? (
              <Text style={styles.precisionGps}>
                Précision : ± {Math.round(coordonnees.precisionMetres)} mètres
              </Text>
            ) : null}
            <View style={styles.badgeGpsSucces}>
              <Text style={styles.texteBadgeGpsSucces}>
                ✓ Coordonnées GPS verrouillées avec succès
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.blocGpsErreur}>
            <Text style={styles.texteGpsErreur}>
              ⚠️ Signal GPS indisponible {gpsErreur ? `(${gpsErreur})` : ''}
            </Text>
            {!permissionAccordee && (
              <TouchableOpacity
                style={styles.boutonDemanderPermission}
                onPress={demanderPermission}
              >
                <Text style={styles.texteBoutonDemanderPermission}>
                  Autoriser la géolocalisation
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* 4. Preuves photographiques (au moins 1 obligatoire) */}
      <View style={styles.carte}>
        <View style={styles.enTeteLigne}>
          <Text style={styles.labelSection}>
            4. Photos des colis et étiquettes * ({photos.length})
          </Text>
          <TouchableOpacity
            style={styles.boutonPrendrePhoto}
            onPress={() => setCameraModalVisible(true)}
          >
            <Text style={styles.texteBoutonPrendrePhoto}>📷 Prendre une photo</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.texteAide}>
          Capturez au minimum 1 photo nette montrant l'état des colis réceptionnés
          et les étiquettes avec code QR.
        </Text>

        {photos.length === 0 ? (
          <View style={styles.blocAlertePhotosManquantes}>
            <Text style={styles.texteAlertePhotosManquantes}>
              ⚠️ Aucune photo enregistrée. Au moins une photo est obligatoire pour
              déverrouiller la soumission.
            </Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.listePhotosMiniatures}
          >
            {photos.map((item, idx) => (
              <View key={item.id} style={styles.vignetteConteneur}>
                <TouchableOpacity onPress={() => setPhotoAgrandie(item)}>
                  <Image source={{ uri: item.uri }} style={styles.vignetteImage} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.boutonSupprimerVignette}
                  onPress={() => handleSupprimerPhoto(item.id)}
                >
                  <Text style={styles.texteSupprimerVignette}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.labelVignette}>Photo #{idx + 1}</Text>
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {/* 5. Bouton de soumission verrouillé sous conditions */}
      <View style={styles.zoneSoumission}>
        {!formulaireComplet && (
          <View style={styles.blocMotifsBlocage}>
            <Text style={styles.titreBlocage}>Conditions requises pour valider :</Text>
            {!aEntrepot && (
              <Text style={styles.motifItem}>• Sélectionner un entrepôt récepteur</Text>
            )}
            {!aNomResponsable && (
              <Text style={styles.motifItem}>• Renseigner le nom du responsable</Text>
            )}
            {!aGpsValide && (
              <Text style={styles.motifItem}>• Relevé GPS automatique requis</Text>
            )}
            {!aPhotosValides && (
              <Text style={styles.motifItem}>• Minimum 1 photo des colis requise</Text>
            )}
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.boutonSoumettre,
            formulaireComplet
              ? styles.boutonSoumettreActif
              : styles.boutonSoumettreVerrouille,
          ]}
          onPress={handleSoumettre}
          disabled={!formulaireComplet}
        >
          {enSoumission ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.texteBoutonSoumettre}>
              {formulaireComplet
                ? '✓ Valider et Enregistrer la Réception'
                : '🔒 Soumission Verrouillée (GPS ou Photo manquant)'}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Modal Caméra */}
      <CameraPreuveModal
        visible={cameraModalVisible}
        photos={photos}
        onChangePhotos={setPhotos}
        onClose={() => setCameraModalVisible(false)}
      />

      {/* Modal Agrandissement photo */}
      <Modal
        visible={photoAgrandie !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoAgrandie(null)}
      >
        <View style={styles.modalApercuFond}>
          <View style={styles.modalApercuBoite}>
            {photoAgrandie && (
              <Image
                source={{ uri: photoAgrandie.uri }}
                style={styles.imageAgrandie}
                resizeMode="contain"
              />
            )}
            <TouchableOpacity
              style={styles.boutonFermerApercu}
              onPress={() => setPhotoAgrandie(null)}
            >
              <Text style={styles.texteFermerApercu}>Fermer l'aperçu</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Sélection entrepôt */}
      <Modal
        visible={modalEntrepotsVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalEntrepotsVisible(false)}
      >
        <View style={styles.modalFiltreFond}>
          <View style={styles.modalFiltreBoite}>
            <Text style={styles.modalFiltreTitre}>
              Choisir l'entrepôt récepteur
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {entrepots.map((ent) => (
                <TouchableOpacity
                  key={ent.id}
                  style={[
                    styles.itemEntrepotListe,
                    entrepotSelectionne?.id === ent.id &&
                      styles.itemEntrepotListeActif,
                  ]}
                  onPress={() => {
                    setEntrepotSelectionne(ent);
                    setModalEntrepotsVisible(false);
                  }}
                >
                  <Text style={styles.nomEntrepotListe}>{ent.nom}</Text>
                  <Text style={styles.lieuEntrepotListe}>
                    {ent.libelle_lieu}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity
              style={styles.boutonAnnulerModal}
              onPress={() => setModalEntrepotsVisible(false)}
            >
              <Text style={styles.texteBoutonAnnuler}>Fermer</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f1f5f9',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  titrePrincipal: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 4,
  },
  sousTitre: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 16,
    lineHeight: 18,
  },
  carte: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  labelSection: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 8,
  },
  labelChamp: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    marginTop: 8,
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0f172a',
  },
  selecteurEntrepot: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nomEntrepotChoisi: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  lieuEntrepotChoisi: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  chevronIcon: {
    fontSize: 14,
    color: '#64748b',
    marginLeft: 8,
  },
  enTeteLigne: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  boutonRafraichirGps: {
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  texteRafraichirGps: {
    color: '#0369a1',
    fontSize: 12,
    fontWeight: '600',
  },
  texteAide: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 10,
    lineHeight: 16,
  },
  blocEtatGps: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    gap: 8,
  },
  texteEtatGps: {
    fontSize: 13,
    color: '#334155',
  },
  blocGpsValide: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 8,
    padding: 12,
  },
  grilleGps: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  celluleGps: {
    flex: 1,
  },
  titreGps: {
    fontSize: 11,
    color: '#166534',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  valeurGps: {
    fontSize: 16,
    fontWeight: '700',
    color: '#14532d',
    fontVariant: ['tabular-nums'],
  },
  precisionGps: {
    fontSize: 11,
    color: '#15803d',
    marginBottom: 6,
  },
  badgeGpsSucces: {
    backgroundColor: '#dcfce7',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  texteBadgeGpsSucces: {
    fontSize: 12,
    fontWeight: '700',
    color: '#166534',
  },
  blocGpsErreur: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 8,
    padding: 12,
  },
  texteGpsErreur: {
    color: '#991b1b',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  boutonDemanderPermission: {
    backgroundColor: '#b91c1c',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  texteBoutonDemanderPermission: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  boutonPrendrePhoto: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  texteBoutonPrendrePhoto: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  blocAlertePhotosManquantes: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 8,
    padding: 12,
  },
  texteAlertePhotosManquantes: {
    color: '#92400e',
    fontSize: 12,
    lineHeight: 16,
  },
  listePhotosMiniatures: {
    flexDirection: 'row',
    marginTop: 8,
  },
  vignetteConteneur: {
    position: 'relative',
    marginRight: 12,
    alignItems: 'center',
  },
  vignetteImage: {
    width: 80,
    height: 80,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  boutonSupprimerVignette: {
    position: 'absolute',
    top: -6,
    right: -6,
    backgroundColor: '#dc2626',
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  texteSupprimerVignette: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  labelVignette: {
    fontSize: 11,
    color: '#475569',
    marginTop: 4,
  },
  zoneSoumission: {
    marginTop: 8,
  },
  blocMotifsBlocage: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  titreBlocage: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  motifItem: {
    fontSize: 12,
    color: '#dc2626',
    lineHeight: 18,
  },
  boutonSoumettre: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boutonSoumettreActif: {
    backgroundColor: '#059669',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  boutonSoumettreVerrouille: {
    backgroundColor: '#94a3b8',
  },
  texteBoutonSoumettre: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
  modalApercuFond: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalApercuBoite: {
    width: '100%',
    height: '80%',
    backgroundColor: '#0f172a',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  imageAgrandie: {
    width: '100%',
    flex: 1,
  },
  boutonFermerApercu: {
    backgroundColor: '#334155',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    marginTop: 12,
  },
  texteFermerApercu: {
    color: '#ffffff',
    fontWeight: '700',
  },
  modalFiltreFond: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalFiltreBoite: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
  },
  modalFiltreTitre: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 12,
  },
  itemEntrepotListe: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  itemEntrepotListeActif: {
    backgroundColor: '#f0fdf4',
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  nomEntrepotListe: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e293b',
  },
  lieuEntrepotListe: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  boutonAnnulerModal: {
    backgroundColor: '#f1f5f9',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 12,
  },
  texteBoutonAnnuler: {
    color: '#334155',
    fontWeight: '700',
  },
});
