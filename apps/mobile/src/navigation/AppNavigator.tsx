import { createNativeStackNavigator } from '@react-navigation/native-stack';
import DistributionScreen from '../screens/DistributionScreen';
import ProduitDetailScreen from '../screens/ProduitDetailScreen';
import ScannerQrScreen from '../screens/ScannerQrScreen';

export type AppNavigatorParamList = {
  ScannerQr: { mode?: 'distribution' } | undefined;
  ProduitDetail: { id: string };
  Distribution: { productId?: string; numeroSerie?: string; modele?: string };
};

const Stack = createNativeStackNavigator<AppNavigatorParamList>();

/** Navigation native du flux inventaire et de saisie de distribution. */
export default function AppNavigator() {
  return (
    <Stack.Navigator initialRouteName="ScannerQr">
      <Stack.Screen name="ScannerQr" component={ScannerQrScreen} options={{ title: 'Scanner un produit' }} />
      <Stack.Screen name="ProduitDetail" component={ProduitDetailScreen} options={{ title: 'Fiche produit' }} />
      <Stack.Screen name="Distribution" component={DistributionScreen} options={{ title: 'Nouvelle distribution' }} />
    </Stack.Navigator>
  );
}
