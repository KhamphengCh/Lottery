"""
Animal-Number Lottery Prediction Model
Predicts last 2 digits + associated animal for lottery results
"""

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler, LabelEncoder
import tensorflow as tf
from tensorflow import keras
from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import LSTM, Dense, Bidirectional, Dropout, Embedding, Concatenate, Input
from tensorflow.keras.optimizers import Adam
import pickle
import os


# Official Lao MWF Lottery — 40-animal mapping (corrected bilingual version).
# Must stay in sync with animal-number-prediction/lib/animal-data.ts
# Fields: name (English), lao_name, thai_name, numbers (last-two-digit values)
ANIMAL_MAPPING = {
    # id=0  Animal 0 — Centipede: numbers 00, 20, 60
    0:  {"name": "Centipede",    "lao_name": "ຂີ້ເຂັບ",        "thai_name": "ตะขาบ",        "numbers": [0,  20, 60]},
    # Animals 1–19 — three numbers each: id, id+40, id+80
    1:  {"name": "Small Fish",   "lao_name": "ປານ້ອຍ",         "thai_name": "ปลาเล็ก",      "numbers": [1,  41, 81]},
    2:  {"name": "Shellfish",    "lao_name": "ຫອຍ",             "thai_name": "หอย",           "numbers": [2,  42, 82]},
    3:  {"name": "Goose",        "lao_name": "ຫ່ານ",            "thai_name": "ห่าน",          "numbers": [3,  43, 83]},
    4:  {"name": "Peacock",      "lao_name": "ນົກຍູງ",          "thai_name": "นกยูง",         "numbers": [4,  44, 84]},
    5:  {"name": "Lion",         "lao_name": "ສິງ",              "thai_name": "สิงโต",         "numbers": [5,  45, 85]},
    6:  {"name": "Tiger",        "lao_name": "ເສືອ",             "thai_name": "เสือ",          "numbers": [6,  46, 86]},
    7:  {"name": "Pig",          "lao_name": "ໝູ",               "thai_name": "หมู",           "numbers": [7,  47, 87]},
    8:  {"name": "Rabbit",       "lao_name": "ກະຕ່າຍ",          "thai_name": "กระต่าย",      "numbers": [8,  48, 88]},
    9:  {"name": "Buffalo",      "lao_name": "ຄວາຍ",             "thai_name": "ควาย",          "numbers": [9,  49, 89]},
    10: {"name": "Otter",        "lao_name": "ນາກນໍ້າ",         "thai_name": "นาก",           "numbers": [10, 50, 90]},
    11: {"name": "Dog",          "lao_name": "ໝາ",               "thai_name": "สุนัข",         "numbers": [11, 51, 91]},
    12: {"name": "Horse",        "lao_name": "ມ້າ",              "thai_name": "ม้า",           "numbers": [12, 52, 92]},
    13: {"name": "Elephant",     "lao_name": "ຊ້າງ",             "thai_name": "ช้าง",          "numbers": [13, 53, 93]},
    14: {"name": "House Cat",    "lao_name": "ແມວບ້ານ",         "thai_name": "แมวบ้าน",      "numbers": [14, 54, 94]},
    15: {"name": "Rat",          "lao_name": "ໜູ",               "thai_name": "หนู",           "numbers": [15, 55, 95]},
    16: {"name": "Bee",          "lao_name": "ເຜິ້ງ",            "thai_name": "ผึ้ง",          "numbers": [16, 56, 96]},
    17: {"name": "Heron",        "lao_name": "ນົກຍາງ",          "thai_name": "นกกระยาง",     "numbers": [17, 57, 97]},
    18: {"name": "Wild Cat",     "lao_name": "ແມວປ່າ",           "thai_name": "แมวป่า",        "numbers": [18, 58, 98]},
    19: {"name": "Butterfly",    "lao_name": "ແມງກະເບື້ອ",     "thai_name": "ผีเสื้อ",       "numbers": [19, 59, 99]},
    # Animals 21–40 — two numbers each: id, id+40  (no id=20)
    21: {"name": "Swallow",      "lao_name": "ນົກແອ່ນ",         "thai_name": "นกนางแอ่น",    "numbers": [21, 61]},
    22: {"name": "Pigeon",       "lao_name": "ນົກກາງແກ",        "thai_name": "นกพิราบ",       "numbers": [22, 62]},
    23: {"name": "Monkey",       "lao_name": "ລີງ",              "thai_name": "ลิง",           "numbers": [23, 63]},
    24: {"name": "Frog",         "lao_name": "ກົບ",              "thai_name": "กบ",            "numbers": [24, 64]},
    25: {"name": "Hawk",         "lao_name": "ແຫຼວ",             "thai_name": "เหยี่ยว",       "numbers": [25, 65]},
    26: {"name": "Naga",         "lao_name": "ນາກບິນ",           "thai_name": "นาค",           "numbers": [26, 66]},
    27: {"name": "Turtle",       "lao_name": "ເຕົ່າ",            "thai_name": "เต่า",          "numbers": [27, 67]},
    28: {"name": "Chicken",      "lao_name": "ໄກ່",              "thai_name": "ไก่",           "numbers": [28, 68]},
    29: {"name": "Eel",          "lao_name": "ອ່ຽນ",             "thai_name": "ปลาไหล",        "numbers": [29, 69]},
    30: {"name": "Big Fish",     "lao_name": "ປາໃຫຍ່",          "thai_name": "ปลาใหญ่",       "numbers": [30, 70]},
    31: {"name": "Shrimp",       "lao_name": "ກຸ້ງ",             "thai_name": "กุ้ง",          "numbers": [31, 71]},
    32: {"name": "Snake",        "lao_name": "ງູ",               "thai_name": "งู",            "numbers": [32, 72]},
    33: {"name": "Spider",       "lao_name": "ແມງມຸມ",          "thai_name": "แมงมุม",        "numbers": [33, 73]},
    34: {"name": "Deer",         "lao_name": "ກວາງ",             "thai_name": "กวาง",          "numbers": [34, 74]},
    35: {"name": "Goat",         "lao_name": "ແບ້",              "thai_name": "แพะ",           "numbers": [35, 75]},
    36: {"name": "Honey Badger", "lao_name": "ເຫງັນ",            "thai_name": "อีเห็น",        "numbers": [36, 76]},
    37: {"name": "Pangolin",     "lao_name": "ລິ່ນ",             "thai_name": "ตัวนิ่ม",       "numbers": [37, 77]},
    38: {"name": "Porcupine",    "lao_name": "ເໝັ້ນ",           "thai_name": "เม่น",          "numbers": [38, 78]},
    39: {"name": "Crab",         "lao_name": "ກະປູ",             "thai_name": "ปู",            "numbers": [39, 79]},
    40: {"name": "Eagle",        "lao_name": "ນົກອິນຊີ",        "thai_name": "อินทรี",        "numbers": [40, 80]},
}

# Pre-built reverse lookup: last-two-digit value → animal_id (faster than scanning dict)
_NUMBER_TO_ANIMAL_ID: dict = {n: aid for aid, d in ANIMAL_MAPPING.items() for n in d["numbers"]}


def get_animal_by_last_two_digits(num):
    """Get animal ID based on last 2 digits (0-99). Returns None if not found."""
    last_two = int(num) % 100
    return _NUMBER_TO_ANIMAL_ID.get(last_two)


class AnimalNumberPredictor:
    def __init__(self, csv_path='datasets/MWF_2023_2030.csv'):
        self.csv_path = csv_path
        self.scaler = StandardScaler()
        self.model = None
        self.window_length = 5
        self.learning_rate = 0.0001
        self.feedback_history = []
        
    def load_and_preprocess_data(self):
        """Load and preprocess MWF dataset for 2-digit + animal prediction"""
        df = pd.read_csv(self.csv_path)
        
        # Remove rows with empty lottery results
        df = df[df['Lottery Result'].notna()]
        df = df[df['Lottery Result'] != '']
        
        # Convert lottery result to string and get last 2 digits + animal
        lottery_results = df['Lottery Result'].astype(str)
        
        processed_results = []
        for result in lottery_results:
            result = result.replace('`', '').strip()
            if not result or result == 'nan':
                continue
            
            # Get last 2 digits
            try:
                full_number = int(result.zfill(6))
                last_two_digits = full_number % 100
                
                # Get animal ID
                animal_id = get_animal_by_last_two_digits(last_two_digits)
                
                if animal_id is not None:
                    processed_results.append({
                        'last_two_digits': last_two_digits,
                        'animal_id': animal_id
                    })
            except ValueError:
                continue
        
        if len(processed_results) < self.window_length + 1:
            raise ValueError(f"Not enough data. Need at least {self.window_length + 1} rows")
        
        df_processed = pd.DataFrame(processed_results)
        return df_processed
    
    def prepare_training_data(self, df):
        """Prepare training sequences for LSTM"""
        train_rows = df.shape[0]
        
        # Features: last_two_digits + animal_id
        features = df[['last_two_digits', 'animal_id']].values
        
        train_samples = []
        train_labels = []
        
        for i in range(0, train_rows - self.window_length):
            train_samples.append(features[i : i+self.window_length])
            train_labels.append(features[i+self.window_length])
        
        train_samples = np.array(train_samples)
        train_labels = np.array(train_labels)
        
        return train_samples, train_labels
    
    def build_model(self, learning_rate=0.0001):
        """Build the LSTM model for 2-digit + animal prediction"""
        model = Sequential()
        model.add(Input(shape=(self.window_length, 2)))

        # LSTM layers
        model.add(Bidirectional(LSTM(128, return_sequences=True)))
        model.add(Dropout(0.2))
        
        model.add(Bidirectional(LSTM(128, return_sequences=True)))
        model.add(Dropout(0.2))
        
        model.add(Bidirectional(LSTM(64, return_sequences=False)))
        model.add(Dropout(0.2))
        
        # Dense layers
        model.add(Dense(64, activation='relu'))
        model.add(Dense(32, activation='relu'))
        
        # Output: [last_two_digits, animal_id]
        model.add(Dense(2))
        
        model.compile(optimizer=Adam(learning_rate=learning_rate), loss='mse', metrics=['mae'])
        
        return model
    
    def train(self, epochs=300, batch_size=32, learning_rate=0.0001, verbose=1):
        """Train the model"""
        # Load and preprocess data
        df = self.load_and_preprocess_data()
        
        # Scale the data
        transformed_dataset = self.scaler.fit_transform(df.values)
        scaled_df = pd.DataFrame(data=transformed_dataset, columns=df.columns, index=df.index)
        
        # Prepare training data
        x_train, y_train = self.prepare_training_data(scaled_df)
        
        # Build model
        self.learning_rate = learning_rate
        self.model = self.build_model(learning_rate=learning_rate)
        
        # Train model
        history = self.model.fit(
            x=x_train, 
            y=y_train, 
            batch_size=batch_size, 
            epochs=epochs, 
            verbose=verbose,
            validation_split=0.1
        )
        
        # Store original dataframe for predictions
        self.df_original = df
        
        return history
    
    def predict_multiple(self, n=5, variation=0.1):
        """Generate multiple predictions with variation
        
        Returns:
            List of predictions, each as {'last_two_digits': int, 'animal_id': int, 'animal_name': str}
        """
        if self.model is None:
            raise ValueError("Model not trained. Call train() first.")
        
        predictions = []
        
        # Get last window_length rows
        base_data = self.df_original.tail(self.window_length)
        base_array = np.array(base_data)
        
        # Scale the base input
        base_scaled = self.scaler.transform(base_array)
        
        for i in range(n):
            # Add slight random variation
            if variation > 0:
                noise = np.random.normal(0, variation, base_scaled.shape)
                x_next = base_scaled + noise
            else:
                x_next = base_scaled
            
            # Reshape for prediction
            x_next_input = x_next.reshape(1, self.window_length, 2)
            
            # Predict
            y_next_pred = self.model.predict(x_next_input, verbose=0)
            
            # Inverse transform
            prediction = self.scaler.inverse_transform(y_next_pred)[0]
            
            # Extract last_two_digits and animal_id
            last_two_digits = int(round(prediction[0])) % 100
            animal_id = int(round(prediction[1]))
            
            # Ensure animal_id is valid (1-40)
            animal_id = max(1, min(40, animal_id))
            
            # Adjust last_two_digits to match animal if possible
            animal_numbers = ANIMAL_MAPPING.get(animal_id, {}).get('numbers', [last_two_digits])
            if last_two_digits not in animal_numbers:
                # Use the first valid number for this animal
                last_two_digits = animal_numbers[0] if animal_numbers else last_two_digits
            
            # Get animal name
            animal_info = ANIMAL_MAPPING.get(animal_id, {})
            animal_name = animal_info.get('name', 'Unknown')
            animal_thai_name = animal_info.get('thai_name', '')
            
            predictions.append({
                'last_two_digits': last_two_digits,
                'animal_id': animal_id,
                'animal_name': animal_name,
                'animal_thai_name': animal_thai_name
            })
        
        return predictions
    
    def record_feedback(self, prediction, actual_last_two_digits, feedback_type):
        """Record feedback for adaptive learning
        
        Args:
            prediction: dict with 'last_two_digits' and 'animal_id'
            actual_last_two_digits: int, the actual last 2 digits from lottery result
            feedback_type: 'exact', 'animal_match', 'partial', 'miss'
        """
        actual_animal_id = get_animal_by_last_two_digits(actual_last_two_digits)
        
        self.feedback_history.append({
            'predicted_digits': prediction['last_two_digits'],
            'predicted_animal': prediction['animal_id'],
            'actual_digits': actual_last_two_digits,
            'actual_animal': actual_animal_id,
            'feedback': feedback_type,
            'learning_rate': self.learning_rate
        })
        
        # Adjust learning rate based on feedback
        self.adjust_parameters()
    
    def adjust_parameters(self):
        """Adjust model parameters based on feedback history"""
        if len(self.feedback_history) < 5:
            return
        
        # Get recent feedback (last 20)
        recent = self.feedback_history[-20:]
        
        # Calculate success metrics
        exact_matches = sum(1 for f in recent if f['feedback'] == 'exact')
        animal_matches = sum(1 for f in recent if f['feedback'] == 'animal_match')
        partial_matches = sum(1 for f in recent if f['feedback'] == 'partial')
        misses = sum(1 for f in recent if f['feedback'] == 'miss')
        
        total = len(recent)
        
        # Adjust learning rate
        if exact_matches / total > 0.3:  # Good performance
            self.learning_rate *= 0.95  # Decrease slightly
        elif misses / total > 0.6:  # Poor performance
            self.learning_rate *= 1.1  # Increase
        
        # Clamp learning rate
        self.learning_rate = max(1e-5, min(1e-3, self.learning_rate))
    
    def compare_with_actual(self, predictions, actual_results):
        """Compare predictions with actual lottery results
        
        Args:
            predictions: List of prediction dicts
            actual_results: List of actual last 2 digits from lottery
        
        Returns:
            Comparison results with match quality
        """
        comparison = {
            'predictions': predictions,
            'actual_results': actual_results,
            'matches': []
        }
        
        for pred in predictions:
            best_match = None
            best_match_type = 'miss'
            
            for actual_digits in actual_results:
                actual_animal_id = get_animal_by_last_two_digits(actual_digits)
                
                if pred['last_two_digits'] == actual_digits:
                    best_match = actual_digits
                    best_match_type = 'exact'
                    break
                elif pred['animal_id'] == actual_animal_id and best_match_type not in ['exact', 'animal_match']:
                    best_match = actual_digits
                    best_match_type = 'animal_match'
                elif abs(pred['last_two_digits'] - actual_digits) <= 5 and best_match_type not in ['exact', 'animal_match', 'partial']:
                    best_match = actual_digits
                    best_match_type = 'partial'
                elif best_match is None:
                    best_match = actual_digits
                    best_match_type = 'miss'
            
            comparison['matches'].append({
                'prediction': pred,
                'best_actual': best_match,
                'actual_animal': get_animal_by_last_two_digits(best_match) if best_match else None,
                'match_type': best_match_type
            })
        
        return comparison
    
    def save_model(self, model_path='animal_number_model.h5', scaler_path='animal_number_scaler.pkl'):
        """Save the trained model and scaler"""
        if self.model is None:
            raise ValueError("Model not trained. Call train() first.")
        
        self.model.save(model_path)
        with open(scaler_path, 'wb') as f:
            pickle.dump(self.scaler, f)
        
        # Save feedback history
        feedback_path = model_path.replace('.h5', '_feedback.pkl')
        with open(feedback_path, 'wb') as f:
            pickle.dump({
                'feedback_history': self.feedback_history,
                'learning_rate': self.learning_rate
            }, f)
        
        print(f"Model saved to {model_path}")
    
    def load_model(self, model_path='animal_number_model.h5', scaler_path='animal_number_scaler.pkl'):
        """Load a trained model and scaler
        
        Returns:
            tuple: (success: bool, error_message: str or None)
        """
        if not os.path.exists(model_path):
            return False, f"Model file not found: {model_path}"
        
        if not os.path.exists(scaler_path):
            return False, f"Scaler file not found: {scaler_path}"
        
        try:
            self.model = keras.models.load_model(model_path)
            
            with open(scaler_path, 'rb') as f:
                self.scaler = pickle.load(f)
            
            # Load feedback history if exists
            feedback_path = model_path.replace('.h5', '_feedback.pkl')
            if os.path.exists(feedback_path):
                with open(feedback_path, 'rb') as f:
                    data = pickle.load(f)
                    self.feedback_history = data.get('feedback_history', [])
                    self.learning_rate = data.get('learning_rate', 0.0001)
            
            # Load original data
            self.df_original = self.load_and_preprocess_data()
            
            print(f"Model loaded from {model_path}")
            return True, None
            
        except Exception as e:
            error_msg = f"Error loading model: {str(e)}"
            print(error_msg)
            return False, error_msg


if __name__ == "__main__":
    # Example usage
    predictor = AnimalNumberPredictor()
    
    print("Training animal-number predictor...")
    predictor.train(epochs=100, verbose=1)
    
    print("\nGenerating 5 predictions...")
    predictions = predictor.predict_multiple(n=5)
    
    for i, pred in enumerate(predictions, 1):
        print(f"Prediction {i}: {pred['last_two_digits']:02d} - {pred['animal_name']} ({pred['animal_thai_name']})")
    
    # Save model
    predictor.save_model()
