import { useState } from 'react';

export interface FormData {
  motherName: string;
  toddlerName: string;
  gender: string;
  email: string;
  whatsapp: string;
  age: string;
  wakeTime: string;
  bedtime: string;
  naps: string;
  napStart: string;
  napEnd: string;
  nightWakings: string;
  wakeDuration: string;
  resettleMethod: string;
  problem: string;
  emotionalState: string;
  parentStyle: string;
}

export function useQuizForm(totalSteps: number = 4) {
  const [formData, setFormData] = useState<FormData>({
    motherName: '',
    toddlerName: '',
    gender: 'boy', // default
    email: '',
    whatsapp: '',
    age: '',
    wakeTime: '',
    bedtime: '',
    naps: '',
    napStart: '',
    napEnd: '',
    nightWakings: '',
    wakeDuration: 'Under 15 minutes',
    resettleMethod: '',
    problem: '',
    emotionalState: "I'm exhausted and desperate for a solution",
    parentStyle: "Medium - I can handle some crying but prefer a gentle approach",
  });

  const [currentStep, setCurrentStep] = useState(1);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const nextStep = () => setCurrentStep(prev => Math.min(prev + 1, totalSteps));
  const prevStep = () => setCurrentStep(prev => Math.max(prev - 1, 1));

  return {
    formData,
    setFormData,
    handleChange,
    currentStep,
    nextStep,
    prevStep,
    totalSteps
  };
}
