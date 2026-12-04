import React, { useRef, useState, useEffect } from 'react';
import { View, TextInput as RNTextInput, TouchableOpacity, Pressable, Platform } from 'react-native';
import { Typography } from './Typography';

export interface OtpInputProps {
  length?: number;
  value: string;
  onChange: (code: string) => void;
  onComplete?: (code: string) => void;
  error?: string | boolean | null;
  disabled?: boolean;
  autoFocus?: boolean;
}

export const OtpInput: React.FC<OtpInputProps> = ({
  length = 6,
  value,
  onChange,
  onComplete,
  error,
  disabled = false,
  autoFocus = false,
}) => {
  const inputRef = useRef<React.ElementRef<typeof RNTextInput>>(null);
  const [isFocused, setIsFocused] = useState(autoFocus);

  const digits = Array.from({ length }, (_, index) => {
    return value[index] || '';
  });

  const activeIndex = Math.min(value.length, length - 1);

  const handleChangeText = (text: string) => {
    // Only accept numeric digits
    const cleaned = text.replace(/[^0-9]/g, '').slice(0, length);
    onChange(cleaned);
    if (cleaned.length === length && onComplete) {
      onComplete(cleaned);
    }
  };

  const handleContainerPress = () => {
    if (disabled) return;
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (autoFocus && !disabled) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [autoFocus, disabled]);

  return (
    <View className="w-full my-2">
      {/* Hidden underlying TextInput with native oneTimeCode / sms-otp support */}
      <RNTextInput
        ref={inputRef}
        value={value}
        onChangeText={handleChangeText}
        maxLength={length}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        editable={!disabled}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          opacity: 0,
        }}
        caretHidden
      />

      {/* Visual Segmented 6-Box Grid */}
      <Pressable
        onPress={handleContainerPress}
        className="flex-row items-center justify-between w-full"
      >
        {digits.map((digit, index) => {
          const isCurrent = isFocused && index === (value.length >= length ? length - 1 : value.length);
          const isFilled = digit.length > 0;
          const hasError = !!error;

          let borderColor = 'border-gray-200';
          let bgColor = 'bg-gray-50';

          if (hasError) {
            borderColor = 'border-red-500';
            bgColor = 'bg-red-50/30';
          } else if (isCurrent) {
            borderColor = 'border-[#FF5100]';
            bgColor = 'bg-orange-50/20';
          } else if (isFilled) {
            borderColor = 'border-[#0F2C59]';
            bgColor = 'bg-white';
          }

          return (
            <View
              key={index}
              style={{
                width: 48,
                height: 56,
              }}
              className={`items-center justify-center rounded-2xl border-2 ${borderColor} ${bgColor} shadow-sm`}
            >
              {isFilled ? (
                <Typography
                  variant="h3"
                  weight="bold"
                  className="font-outfit-bold text-[#0F2C59] text-2xl text-center"
                >
                  {digit}
                </Typography>
              ) : isCurrent ? (
                <View className="w-0.5 h-6 bg-[#FF5100] rounded-full animate-pulse" />
              ) : (
                <View className="w-2 h-2 rounded-full bg-gray-300" />
              )}
            </View>
          );
        })}
      </Pressable>

      {typeof error === 'string' && error.length > 0 && (
        <Typography variant="caption" className="font-outfit text-red-500 text-center mt-2">
          {error}
        </Typography>
      )}
    </View>
  );
};
