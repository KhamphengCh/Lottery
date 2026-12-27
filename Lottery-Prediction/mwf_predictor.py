"""
Lao Lottery Prediction Model
Adapted from Powerball.ipynb for MWF_2023_2030.csv dataset
"""

import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler
import tensorflow as tf
from tensorflow import keras
from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import LSTM, Dense, Bidirectional, Dropout, Input
from tensorflow.keras.optimizers import Adam
import pickle
import os


class MWFPredictor:
    def __init__(self, csv_path='datasets/MWF_2023_2030.csv'):
        self.csv_path = csv_path
        self.scaler = StandardScaler()
        self.model = None
        self.window_length = 7
        self.number_of_features = 6  # 6 digits in lottery result
        self.df_original = None
        self.fit_rows = None
        
    def load_and_preprocess_data(self):
        """Load and preprocess MWF dataset"""
        df = pd.read_csv(self.csv_path)
        
        # Remove rows with empty lottery results
        df = df[df['Lottery Result'].notna()]
        df = df[df['Lottery Result'] != '']
        
        # Convert lottery result to string and handle leading zeros (backtick notation)
        lottery_results = df['Lottery Result'].astype(str)
        
        # Remove backticks and ensure 6 digits (pad with zeros if needed)
        processed_results = []
        for result in lottery_results:
            # Remove backtick if present and strip whitespace
            result = result.replace('`', '').strip()
            # Skip if empty after processing
            if not result or result == 'nan':
                continue
            # Pad to 6 digits if needed
            result = result.zfill(6)
            # Validate that it's numeric
            try:
                # Convert to list of digits
                digits = [int(d) for d in result]
                if len(digits) == 6:
                    processed_results.append(digits)
            except ValueError:
                continue
        
        if len(processed_results) < self.window_length + 1:
            raise ValueError(f"Not enough data. Need at least {self.window_length + 1} rows, but got {len(processed_results)}")
        
        # Create DataFrame with 6 digit columns
        df_processed = pd.DataFrame(processed_results, columns=[str(i) for i in range(6)])
        
        return df_processed
    
    def prepare_training_data(self, df):
        """Prepare training sequences"""
        train_rows = df.shape[0]
        train_samples = np.empty([train_rows - self.window_length, self.window_length, self.number_of_features], dtype=float)
        train_labels = np.empty([train_rows - self.window_length, self.number_of_features], dtype=float)
        
        for i in range(0, train_rows - self.window_length):
            train_samples[i] = df.iloc[i : i+self.window_length, 0 : self.number_of_features].values
            train_labels[i] = df.iloc[i+self.window_length : i+self.window_length+1, 0 : self.number_of_features].values
        
        return train_samples, train_labels
    
    def build_model(self, learning_rate=0.0001):
        """Build the LSTM model
        
        Args:
            learning_rate: learning rate for optimizer
        """
        model = Sequential()
        model.add(Input(shape=(self.window_length, self.number_of_features)))

        # First bidirectional LSTM layer
        model.add(Bidirectional(LSTM(240, return_sequences=True)))
        model.add(Dropout(0.2))
        
        # Second bidirectional LSTM layer
        model.add(Bidirectional(LSTM(240,
                            return_sequences=True)))
        model.add(Dropout(0.2))
        
        # Third bidirectional LSTM layer
        model.add(Bidirectional(LSTM(240,
                            return_sequences=True)))
        
        # Fourth bidirectional LSTM layer
        model.add(Bidirectional(LSTM(240,
                            return_sequences=False)))
        model.add(Dropout(0.2))
        
        # Dense layers
        model.add(Dense(70))
        model.add(Dense(self.number_of_features))
        
        model.compile(optimizer=Adam(learning_rate=learning_rate), loss='mse', metrics=['accuracy'])
        
        return model
    
    def train(self, epochs=400, batch_size=100, learning_rate=0.0001, verbose=1,
              callbacks=None, validation_split=0.2):
        """Train the model with a train/validation split for Stage 5 evaluation.

        Args:
            epochs: training epochs
            batch_size: batch size
            learning_rate: optimizer learning rate
            verbose: verbosity level (0=silent, 1=progress bar, 2=one line/epoch)
            callbacks: optional list of Keras callbacks (e.g. for progress tracking)
            validation_split: fraction of data held out for validation (default 0.2)
        """
        # Load and preprocess data
        df = self.load_and_preprocess_data()

        # Scale the data
        transformed_dataset = self.scaler.fit_transform(df.values)
        scaled_df = pd.DataFrame(data=transformed_dataset, index=df.index)

        # Prepare training data
        x_train, y_train = self.prepare_training_data(scaled_df)

        # Build model
        self.model = self.build_model(learning_rate=learning_rate)

        # Train model with validation split so val_loss is tracked each epoch
        history = self.model.fit(
            x=x_train,
            y=y_train,
            batch_size=batch_size,
            epochs=epochs,
            verbose=verbose,
            callbacks=callbacks or [],
            validation_split=validation_split,
        )

        # Store original dataframe for predictions
        self.df_original = df
        # How many of the oldest draws the weights were fitted on (the rest is validation)
        fitted = int(np.floor(len(x_train) * (1 - validation_split)))
        self.fit_rows = fitted + self.window_length

        return history
    
    def fine_tune(self, epochs=50, batch_size=32, learning_rate=0.00001, callbacks=None, holdout=30):
        """Continue training the existing model. It does NOT start again from zero.

        Works on a copy, so the current model is kept if anything fails.
        The newest `holdout` draws are used only for validation.
        """
        if self.model is None:
            raise ValueError("No trained model to fine-tune. Run full training first.")

        df = self.load_and_preprocess_data()
        # Keep the scaler the model was trained with
        scaled = pd.DataFrame(self.scaler.transform(df.values))
        x, y = self.prepare_training_data(scaled)
        if len(x) <= holdout * 2:
            raise ValueError(f"Not enough draws to fine-tune: {len(df)}")

        model = keras.models.clone_model(self.model)
        model.set_weights(self.model.get_weights())
        model.compile(optimizer=Adam(learning_rate=learning_rate), loss='mse', metrics=['accuracy'])
        history = model.fit(
            x[:-holdout], y[:-holdout], validation_data=(x[-holdout:], y[-holdout:]),
            batch_size=batch_size, epochs=epochs, verbose=0, callbacks=callbacks or [],
        )
        self.model = model
        self.df_original = df
        self.fit_rows = len(df) - holdout
        return history

    def set_history(self, digits):
        """Use the newest draws as input, without retraining."""
        self.df_original = pd.DataFrame(digits, columns=[str(i) for i in range(6)])

    def predict_history(self, digits, start):
        """One prediction for each draw from `start`, using only the draws before it."""
        if self.model is None:
            raise ValueError("Model not trained. Call train() first.")
        w = self.window_length
        scaled = self.scaler.transform(np.asarray(digits, dtype=float))
        x = np.array([scaled[i - w:i] for i in range(start, len(digits))])
        y = self.scaler.inverse_transform(self.model.predict(x, batch_size=64, verbose=0))
        return np.clip(np.round(y).astype(int), 0, 9)

    def predict_next(self):
        """Predict the next lottery numbers"""
        if self.model is None:
            raise ValueError("Model not trained. Call train() first.")
        
        # Get last window_length rows
        next_data = self.df_original.tail(self.window_length)
        next_array = np.array(next_data)
        
        # Scale the input
        x_next = self.scaler.transform(next_array)
        
        # Predict
        y_next_pred = self.model.predict(np.array([x_next]), verbose=0)
        
        # Inverse transform
        prediction = self.scaler.inverse_transform(y_next_pred)[0]
        
        # Round to integers
        prediction_int = np.round(prediction).astype(int)
        
        # Ensure digits are between 0-9
        prediction_int = np.clip(prediction_int, 0, 9)
        
        return prediction_int
    
    def predict_multiple(self, n=10, variation=0.1):
        """Generate multiple diverse predictions.

        Strategy for diversity (rather than repeating near-identical numbers):
        1. Each prediction uses a *different historical window* (sliding back 0–10 draws).
        2. Noise amplitude grows with the prediction index so later results diverge more.
        3. Duplicate predictions are rejected and retried (up to 8× n attempts).
        4. Any remaining slots are filled with random valid digits.

        Args:
            n:         Number of distinct predictions to return.
            variation: Base noise scale (0.0 = deterministic, 0.1 = default, 1.0 = max).

        Returns:
            List of n numpy arrays, each containing 6 digit values (0–9).
        """
        if self.model is None:
            raise ValueError("Model not trained. Call train() first.")

        predictions = []
        seen: set = set()
        total_rows = len(self.df_original)
        max_attempts = n * 8
        attempts = 0

        while len(predictions) < n and attempts < max_attempts:
            attempts += 1
            idx = len(predictions)

            # ── Different window per prediction ────────────────────────────────
            # First prediction: always the latest window (most relevant).
            # Later predictions: slide back by a random offset so the model
            # sees structurally different recent-history sequences.
            if variation > 0 and idx > 0:
                max_offset = min(10, total_rows - self.window_length)
                offset = np.random.randint(0, max(1, max_offset))
            else:
                offset = 0

            start = max(0, total_rows - self.window_length - offset)
            window_data  = self.df_original.iloc[start : start + self.window_length]
            window_array = np.array(window_data)
            window_scaled = self.scaler.transform(window_array)

            # ── Noise grows with index so predictions spread apart ─────────────
            if variation > 0:
                noise_scale = variation * (1.0 + idx * 0.25)
                noise  = np.random.normal(0, noise_scale, window_scaled.shape)
                x_next = window_scaled + noise
            else:
                x_next = window_scaled

            y_pred      = self.model.predict(np.array([x_next]), verbose=0)
            prediction  = self.scaler.inverse_transform(y_pred)[0]
            pred_int    = np.round(prediction).astype(int)
            pred_int    = np.clip(pred_int, 0, 9)

            key = tuple(pred_int)
            if key not in seen:
                seen.add(key)
                predictions.append(pred_int)

        # ── Fallback: fill any remaining slots with random unique digits ───────
        while len(predictions) < n:
            pred = np.random.randint(0, 10, 6)
            key  = tuple(pred)
            if key not in seen:
                seen.add(key)
                predictions.append(pred)

        return predictions
    
    def get_actual_results(self, limit=None):
        """Get actual lottery results from the CSV file
        
        Args:
            limit: Number of recent results to return (None for all)
        
        Returns:
            DataFrame with actual lottery results
        """
        df = pd.read_csv(self.csv_path)
        df = df[df['Lottery Result'].notna()]
        df = df[df['Lottery Result'] != '']
        
        # Process lottery results
        processed_results = []
        valid_indices = []
        
        lottery_results = df['Lottery Result'].astype(str)
        for idx, result in enumerate(lottery_results):
            result = result.replace('`', '').strip()
            if result and result != 'nan':
                try:
                    result = result.zfill(6)
                    processed_results.append(result)
                    valid_indices.append(idx)
                except ValueError:
                    continue
        
        df_actual = df.iloc[valid_indices].copy()
        df_actual['Lottery Result Processed'] = processed_results
        
        if limit:
            df_actual = df_actual.tail(limit)
        
        return df_actual
    
    def compare_predictions(self, predictions, compare_with_recent=50):
        """Compare predictions with actual results
        
        Args:
            predictions: List of predicted digit arrays
            compare_with_recent: Number of recent actual results to compare with
        
        Returns:
            Dictionary with comparison results
        """
        # Get actual results
        df_actual = self.get_actual_results(limit=compare_with_recent)
        actual_results = df_actual['Lottery Result Processed'].tolist()
        
        # Convert predictions to strings
        pred_strings = [''.join(map(str, pred)) for pred in predictions]
        
        comparison_results = {
            'predictions': pred_strings,
            'actual_results': actual_results,
            'exact_matches': [],
            'digit_matches': [],
            'closest_matches': []
        }
        
        # Find exact matches
        for pred in pred_strings:
            if pred in actual_results:
                comparison_results['exact_matches'].append({
                    'prediction': pred,
                    'actual': pred,
                    'match_type': 'exact'
                })
        
        # Calculate digit matches for each prediction
        for pred in pred_strings:
            best_match = None
            best_match_count = 0
            best_match_actual = None
            
            for actual in actual_results:
                # Count matching digits in same positions
                match_count = sum(1 for p, a in zip(pred, actual) if p == a)
                
                if match_count > best_match_count:
                    best_match_count = match_count
                    best_match = pred
                    best_match_actual = actual
            
            comparison_results['digit_matches'].append({
                'prediction': pred,
                'best_actual': best_match_actual,
                'matching_digits': best_match_count,
                'total_digits': 6
            })
        
        # Find closest matches (by numeric difference)
        for pred in pred_strings:
            pred_num = int(pred)
            closest = None
            min_diff = float('inf')
            
            for actual in actual_results:
                actual_num = int(actual)
                diff = abs(pred_num - actual_num)
                
                if diff < min_diff:
                    min_diff = diff
                    closest = actual
            
            comparison_results['closest_matches'].append({
                'prediction': pred,
                'closest_actual': closest,
                'difference': min_diff
            })
        
        return comparison_results
    
    def save_model(self, model_path='mwf_model.h5', scaler_path='mwf_scaler.pkl'):
        """Save the trained model and scaler"""
        if self.model is None:
            raise ValueError("Model not trained. Call train() first.")
        
        self.model.save(model_path)
        with open(scaler_path, 'wb') as f:
            pickle.dump(self.scaler, f)
        
        print(f"Model saved to {model_path}")
        print(f"Scaler saved to {scaler_path}")
    
    def load_model(self, model_path='mwf_model.h5', scaler_path='mwf_scaler.pkl'):
        """Load a trained model and scaler
        
        Returns:
            tuple: (success: bool, error_message: str or None)
        """
        # Check if files exist
        if not os.path.exists(model_path):
            return False, f"Model file not found: {model_path}"
        
        if not os.path.exists(scaler_path):
            return False, f"Scaler file not found: {scaler_path}"
        
        try:
            # Load the model
            self.model = keras.models.load_model(model_path)
            
            # Load the scaler
            with open(scaler_path, 'rb') as f:
                self.scaler = pickle.load(f)
            
            # Load original data for predictions
            self.df_original = self.load_and_preprocess_data()
            
            print(f"Model loaded from {model_path}")
            return True, None
            
        except Exception as e:
            error_msg = f"Error loading model: {str(e)}"
            print(error_msg)
            # Reset state on error
            self.model = None
            self.scaler = StandardScaler()
            self.df_original = None
            return False, error_msg


if __name__ == "__main__":
    # Example usage
    predictor = MWFPredictor()
    
    print("Training model...")
    predictor.train(epochs=100, verbose=1)  # Reduced epochs for testing
    
    print("\nPredicting next lottery numbers...")
    prediction = predictor.predict_next()
    print(f"Predicted digits: {prediction}")
    print(f"Predicted number: {''.join(map(str, prediction))}")
    
    # Save model
    predictor.save_model()
