import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from './src/context/AuthContext';
import AppNavigator from './src/navigation/AppNavigator';
import { LanguageProvider } from './src/context/LanguageContext';
import ZipperWatcher from './src/components/ZipperWatcher';

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <AppNavigator />
        <ZipperWatcher />
      </AuthProvider>
    </LanguageProvider>
  );
}