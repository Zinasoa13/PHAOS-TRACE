import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ScannerQrScreen from '../screens/ScannerQrScreen';
import ProduitDetailScreen from '../screens/ProduitDetailScreen';
import DistributionScreen from '../screens/DistributionScreen';

export type InventaireStackParamList = {
  ScannerQr: { mode?: 'distribution' } | undefined;
  ProduitDetail: { id: string };
  Distribution: { productId?: string; numeroSerie?: string; modele?: string };
};

const Stack = createNativeStackNavigator<InventaireStackParamList>();

export default function InventaireNavigator() {
  return <Stack.Navigator initialRouteName="ScannerQr">
    <Stack.Screen name="ScannerQr" component={ScannerQrScreen} options={{ title: 'Scanner un produit' }} />
    <Stack.Screen name="ProduitDetail" component={ProduitDetailScreen} options={{ title: 'Fiche produit' }} />
    <Stack.Screen name="Distribution" component={DistributionScreen} options={{ title: 'Nouvelle distribution' }} />
  </Stack.Navigator>;
}
