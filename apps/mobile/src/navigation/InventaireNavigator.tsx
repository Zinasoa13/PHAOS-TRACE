import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ScannerQrScreen from '../screens/ScannerQrScreen';
import ProduitDetailScreen from '../screens/ProduitDetailScreen';

export type InventaireStackParamList = {
  ScannerQr: undefined;
  ProduitDetail: { id: string };
};

const Stack = createNativeStackNavigator<InventaireStackParamList>();

export default function InventaireNavigator() {
  return <Stack.Navigator initialRouteName="ScannerQr">
    <Stack.Screen name="ScannerQr" component={ScannerQrScreen} options={{ title: 'Scanner un produit' }} />
    <Stack.Screen name="ProduitDetail" component={ProduitDetailScreen} options={{ title: 'Fiche produit' }} />
  </Stack.Navigator>;
}
