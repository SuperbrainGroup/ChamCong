import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { DirectorAssistantModal } from './DirectorAssistantModal';

interface DirectorAssistantPageProps {
  onClose: () => void;
}

export const DirectorAssistantPage: React.FC<DirectorAssistantPageProps> = ({ onClose }) => {
  const { companies, selectedCompany } = useAuth();

  return (
    <DirectorAssistantModal
      companies={companies}
      selectedCompany={selectedCompany}
      onClose={onClose}
    />
  );
};
