-- Initialize database schema
-- This script runs automatically when the PostgreSQL container starts

-- Create extensions if needed
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Main lottery results table
CREATE TABLE IF NOT EXISTS lottery_results (
    id SERIAL PRIMARY KEY,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    month_name VARCHAR(20),
    date INTEGER NOT NULL,
    day VARCHAR(20) NOT NULL,
    lottery_result VARCHAR(10) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    source VARCHAR(20) DEFAULT 'import',
    CONSTRAINT unique_lottery_date UNIQUE(year, month, date)
);

-- Predictions table
CREATE TABLE IF NOT EXISTS predictions (
    id SERIAL PRIMARY KEY,
    prediction_date TIMESTAMP NOT NULL,
    prediction_type VARCHAR(20) NOT NULL,
    predicted_value VARCHAR(50) NOT NULL,
    animal_id INTEGER,
    animal_name VARCHAR(50),
    variation_used DECIMAL(5, 3),
    model_version VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Feedback table for learning
CREATE TABLE IF NOT EXISTS prediction_feedback (
    id SERIAL PRIMARY KEY,
    prediction_id INTEGER REFERENCES predictions(id) ON DELETE CASCADE,
    actual_result VARCHAR(10),
    actual_date DATE,
    feedback_type VARCHAR(20) NOT NULL,
    match_quality VARCHAR(20),
    learning_rate DECIMAL(10, 8),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Model performance tracking
CREATE TABLE IF NOT EXISTS model_performance (
    id SERIAL PRIMARY KEY,
    model_type VARCHAR(20) NOT NULL,
    date DATE NOT NULL,
    total_predictions INTEGER DEFAULT 0,
    exact_matches INTEGER DEFAULT 0,
    animal_matches INTEGER DEFAULT 0,
    partial_matches INTEGER DEFAULT 0,
    misses INTEGER DEFAULT 0,
    accuracy_rate DECIMAL(5, 2),
    learning_rate DECIMAL(10, 8),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_lottery_date ON lottery_results(year, month, date);
CREATE INDEX IF NOT EXISTS idx_prediction_date ON predictions(prediction_date);
CREATE INDEX IF NOT EXISTS idx_feedback_date ON prediction_feedback(actual_date);
CREATE INDEX IF NOT EXISTS idx_model_performance_date ON model_performance(date);

-- Create updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply trigger to lottery_results table
DROP TRIGGER IF EXISTS update_lottery_results_updated_at ON lottery_results;
CREATE TRIGGER update_lottery_results_updated_at
    BEFORE UPDATE ON lottery_results
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Grant permissions
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO lottery_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO lottery_user;

-- Insert some example data (optional)
COMMENT ON TABLE lottery_results IS 'Stores all lottery draw results';
COMMENT ON TABLE predictions IS 'Stores model predictions for tracking';
COMMENT ON TABLE prediction_feedback IS 'Stores feedback for model learning';
COMMENT ON TABLE model_performance IS 'Tracks model performance metrics';
